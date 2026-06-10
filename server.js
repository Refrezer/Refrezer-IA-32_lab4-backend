const express = require('express');
const sequelize = require('./config/database');
const User = require('./models/User');
const Post = require('./models/Post');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto'); // Вбудований модуль для генерації випадкових токенів 
const { OAuth2Client } = require('google-auth-library');

// Зазвичай цей ключ генерується в Google Cloud Console. 
// Для лабораторної використовуємо заглушку.
const GOOGLE_CLIENT_ID = "123456789-testkpi.apps.googleusercontent.com";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
const SECRET_KEY = "super_secret_kpi_key";
const REFRESH_SECRET_KEY = "super_refresh_kpi_key"; // Ключ для довгострокових токенів

const app = express();
const PORT = 3000;

app.use(express.json());

// ==========================================
// НАЛАШТУВАННЯ ЗВ'ЯЗКІВ
// ==========================================
User.hasMany(Post, { foreignKey: 'userId', onDelete: 'CASCADE' });
Post.belongsTo(User, { foreignKey: 'userId' });

// ==========================================
// MIDDLEWARE
// ==========================================
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; 

    if (!token) return res.status(401).json({ message: "Доступ заборонено. Немає токена" });

    jwt.verify(token, SECRET_KEY, (err, decodedUser) => {
        if (err) return res.status(403).json({ message: "Недійсний або прострочений токен" });
        req.user = decodedUser; 
        next();
    });
};

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { message: "Забагато невдалих спроб входу. Спробуйте пізніше." }
});

// ==========================================
// АВТЕНТИФІКАЦІЯ ТА АВТОРИЗАЦІЯ
// ==========================================
// POST /register - Реєстрація нового користувача з генерацією Email-токена
app.post('/register', async (req, res, next) => {
    try {
        const { name, email, password, confirmPassword } = req.body;
        if (!name || !email || !password || !confirmPassword) return res.status(400).json({ message: "Всі поля обов'язкові" });
        if (password.length < 6) return res.status(400).json({ message: "Пароль мінімум 6 символів" });
        if (password !== confirmPassword) return res.status(400).json({ message: "Паролі не співпадають" });
        
        const userExists = await User.findOne({ where: { email } });
        if (userExists) return res.status(400).json({ message: "Користувач вже існує" });

        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Генеруємо випадковий унікальний токен для підтвердження email
        const emailToken = crypto.randomBytes(32).toString('hex');

        const newUser = await User.create({ 
            name, 
            email, 
            password: hashedPassword,
            emailToken: emailToken,
            isVerified: false // Користувач не верифікований
        });

        // Імітуємо відправку листа — виводимо посилання для активації в консоль сервера
        console.log('\n--- [СИМУЛЯЦІЯ ВІДПРАВКИ EMAIL] ---');
        console.log(`Кому: ${email}`);
        console.log(`Для підтвердження пошти перейдіть за посиланням:`);
        console.log(`http://localhost:3000/verify-email?token=${emailToken}`);
        console.log('-----------------------------------\n');

        res.status(201).json({ message: "Реєстрація успішна! На вашу пошту відправлено посилання для підтвердження акаунту (дивіться консоль сервера)." });
    } catch (error) { next(error); }
});

// POST /login - Вхід в систему (з перевіркою підтвердження email)
app.post('/login', loginLimiter, async (req, res, next) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ where: { email } });
        if (!user) return res.status(400).json({ message: "Користувача не знайдено" });

        // БЛОКУВАННЯ: Якщо email не підтверджено — не пускаємо в систему
        if (!user.isVerified) {
            return res.status(401).json({ message: "Будь ласка, підтвердіть ваш email перед входом в систему." });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ message: "Невірний пароль" });

        const accessToken = jwt.sign({ id: user.id, email: user.email, role: user.role }, SECRET_KEY, { expiresIn: "15m" });
        const refreshToken = jwt.sign({ id: user.id }, REFRESH_SECRET_KEY, { expiresIn: "7d" });

        await User.update({ refreshToken }, { where: { id: user.id } });

        res.json({ message: "Успішний вхід", accessToken, refreshToken });
    } catch (error) { next(error); }
}); 

// POST /google-login - Авторизація через Google OAuth 2.0
app.post('/google-login', async (req, res, next) => {
    try {
        const { googleToken } = req.body;
        if (!googleToken) return res.status(400).json({ message: "Відсутній токен Google" });

        // 1. Звертаємося до Google для перевірки токена 
        // (у тестовому середовищі без реального GOOGLE_CLIENT_ID це видасть помилку, 
        // але логіка написана повністю за стандартами продакшену)
        const ticket = await googleClient.verifyIdToken({
            idToken: googleToken,
            audience: GOOGLE_CLIENT_ID,
        });

        // 2. Отримуємо дані профілю з Google
        const payload = ticket.getPayload();
        const { email, name } = payload;

        // 3. Шукаємо користувача в нашій базі
        let user = await User.findOne({ where: { email } });

        // 4. Якщо це новий користувач — автоматично реєструємо його
        if (!user) {
            // Генеруємо випадковий складний пароль, оскільки юзер входить через Google
            const randomPassword = crypto.randomBytes(16).toString('hex');
            const hashedPassword = await bcrypt.hash(randomPassword, 10);

            user = await User.create({
                name: name,
                email: email,
                password: hashedPassword,
                isVerified: true // Пошта від Google за замовчуванням підтверджена
            });
        }

        // 5. Видаємо наші власні токени доступу
        const accessToken = jwt.sign({ id: user.id, email: user.email, role: user.role }, SECRET_KEY, { expiresIn: "15m" });
        const refreshToken = jwt.sign({ id: user.id }, REFRESH_SECRET_KEY, { expiresIn: "7d" });

        await User.update({ refreshToken }, { where: { id: user.id } });

        res.json({ message: "Успішний вхід через Google", accessToken, refreshToken });
    } catch (error) { 
        // Якщо токен недійсний або фейковий, Google Auth викине помилку
        console.error("Помилка Google OAuth:", error.message);
        res.status(401).json({ message: "Недійсний токен Google. Авторизація відхилена." });
    }
});

// GET /verify-email - Підтвердження пошти за токеном з посилання
app.get('/verify-email', async (req, res, next) => {
    try {
        const { token } = req.query;
        if (!token) return res.status(400).json({ message: "Токен відсутній" });

        const user = await User.findOne({ where: { emailToken: token } });
        if (!user) return res.status(400).json({ message: "Недійсний або застарілий токен підтвердження" });

        // Активуємо користувача та очищуємо токен
        await User.update({ isVerified: true, emailToken: null }, { where: { id: user.id } });

        res.send('<h1>Email успішно підтверджено!</h1><p>Тепер ви можете закрити цю сторінку та увійти у свій акаунт через Postman.</p>');
    } catch (error) { next(error); }
});

// POST /forgot-password - Запит на відновлення пароля
app.post('/forgot-password', async (req, res, next) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ where: { email } });
        
        // З міркувань безпеки у продакшені зазвичай повертають 200, навіть якщо юзера немає, 
        // але для лабораторної повернемо помилку, щоб було зручно тестувати
        if (!user) return res.status(404).json({ message: "Користувача з таким email не знайдено" });

        // Генеруємо токен скидання та час його дії (1 година)
        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenExpiry = Date.now() + 3600000; // Поточний час + 1 година

        await User.update({ resetToken, resetTokenExpiry }, { where: { id: user.id } });

        // Імітуємо відправку листа для скидання пароля в консоль
        console.log('\n--- [СИМУЛЯЦІЯ ВІДПРАВКИ EMAIL: ВІДНОВЛЕННЯ ПАРОЛЯ] ---');
        console.log(`Кому: ${email}`);
        console.log(`Для скидання вашого пароля відправте POST запит на адресу:`);
        console.log(`http://localhost:3000/reset-password з токеном: ${resetToken}`);
        console.log('-------------------------------------------------------\n');

        res.json({ message: "Посилання для скидання пароля надіслано (дивіться консоль сервера)." });
    } catch (error) { next(error); }
});

// POST /reset-password - Встановлення нового пароля за токеном
app.post('/reset-password', async (req, res, next) => {
    try {
        const { token, newPassword } = req.body;
        if (!token || !newPassword) return res.status(400).json({ message: "Токен та новий пароль обов'язкові" });
        if (newPassword.length < 6) return res.status(400).json({ message: "Пароль мінімум 6 символів" });

        // Шукаємо користувача з цим токеном, у якого час дії токена ще не минув
        const user = await User.findOne({
            where: {
                resetToken: token,
                resetTokenExpiry: { [sequelize.Sequelize.Op.gt]: Date.now() } // Op.gt означає "більше ніж поточний час"
            }
        });

        if (!user) return res.status(400).json({ message: "Токен недійсний або його час дії закінчився" });

        // Хешуємо новий пароль та очищуємо поля скидання
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await User.update({ 
            password: hashedPassword, 
            resetToken: null, 
            resetTokenExpiry: null 
        }, { where: { id: user.id } });

        res.json({ message: "Пароль успішно змінено! Тепер ви можете увійти з новим паролем." });
    } catch (error) { next(error); }
});

// НОВИЙ МАРШРУТ: Оновлення токена
app.post('/refresh', async (req, res, next) => {
    try {
        const { refreshToken } = req.body;
        if (!refreshToken) return res.status(401).json({ message: "Необхідний Refresh Token" });

        // Перевіряємо, чи є такий токен у базі (щоб його не можна було підробити)
        const user = await User.findOne({ where: { refreshToken } });
        if (!user) return res.status(403).json({ message: "Недійсний Refresh Token" });

        // Перевіряємо сам токен
        jwt.verify(refreshToken, REFRESH_SECRET_KEY, (err, decoded) => {
            if (err) return res.status(403).json({ message: "Refresh Token прострочений" });

            // Якщо все ок, видаємо новий короткостроковий токен
            const newAccessToken = jwt.sign({ id: user.id, email: user.email, role: user.role }, SECRET_KEY, { expiresIn: "15m" });
            res.json({ accessToken: newAccessToken });
        });
    } catch (error) { next(error); }
});

app.post('/logout', authenticateToken, async (req, res, next) => {
    try {
        // Видаляємо refreshToken з бази (тепер з ним неможливо буде оновити сесію)
        await User.update({ refreshToken: null }, { where: { id: req.user.id } });
        res.json({ message: "Успішний вихід із системи." });
    } catch (error) { next(error); }
});

// ==========================================
// УПРАВЛІННЯ ПРОФІЛЕМ
// ==========================================
app.get('/profile', authenticateToken, async (req, res, next) => {
    try {
        const user = await User.findByPk(req.user.id, { attributes: { exclude: ['password', 'refreshToken'] } });
        res.json({ message: "Доступ дозволено", user });
    } catch (error) { next(error); }
});

app.put('/profile', authenticateToken, async (req, res, next) => {
    try {
        const { name, email } = req.body;
        if (email) {
            const emailExists = await User.findOne({ where: { email } });
            if (emailExists && emailExists.id !== req.user.id) return res.status(400).json({ message: "Email зайнятий" });
        }
        await User.update({ name, email }, { where: { id: req.user.id } });
        const updatedUser = await User.findByPk(req.user.id, { attributes: { exclude: ['password', 'refreshToken'] } });
        res.json({ message: "Профіль оновлено", user: updatedUser });
    } catch (error) { next(error); }
});

app.put('/profile/password', authenticateToken, async (req, res, next) => {
    try {
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) return res.status(400).json({ message: "Вкажіть паролі" });
        if (newPassword.length < 6) return res.status(400).json({ message: "Мінімум 6 символів" });

        const user = await User.findByPk(req.user.id);
        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) return res.status(400).json({ message: "Невірний старий пароль" });

        const hashedNewPassword = await bcrypt.hash(newPassword, 10);
        await User.update({ password: hashedNewPassword }, { where: { id: req.user.id } });
        res.json({ message: "Пароль успішно змінено" });
    } catch (error) { next(error); }
});

app.delete('/profile', authenticateToken, async (req, res, next) => {
    try {
        await User.destroy({ where: { id: req.user.id } });
        res.json({ message: "Акаунт видалено" });
    } catch (error) { next(error); }
});

// ==========================================
// МАРШРУТИ ДЛЯ ПОСТІВ
// ==========================================
app.get('/users', async (req, res, next) => {
    try {
        const users = await User.findAll({ include: Post, attributes: { exclude: ['password', 'refreshToken'] } });
        res.json(users);
    } catch (error) { next(error); }
});

app.get('/posts', async (req, res, next) => {
    try {
        const posts = await Post.findAll({ include: [{ model: User, attributes: ['id', 'name', 'email'] }] });
        res.json(posts);
    } catch (error) { next(error); }
});

app.post('/posts', authenticateToken, async (req, res, next) => {
    try {
        const { title, content } = req.body;
        // Тепер postId жорстко прив'язується до того, хто відправив токен (req.user.id)
        const newPost = await Post.create({ title, content, userId: req.user.id });
        res.status(201).json({ message: 'Пост створено', post: newPost });
    } catch (error) { next(error); }
});

app.put('/posts/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, content } = req.body;
        
        const post = await Post.findByPk(id);
        if (!post) return res.status(404).json({ message: 'Пост не знайдено' });
        // Перевіряємо, чи пост належить цьому юзеру (або чи він адмін)
        if (post.userId !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Ви не можете редагувати чужий пост' });
        }

        await post.update({ title, content });
        res.json({ message: 'Пост оновлено', post });
    } catch (error) { next(error); }
});

app.delete('/posts/:id', authenticateToken, async (req, res, next) => {
    try {
        const { id } = req.params;
        const post = await Post.findByPk(id);
        if (!post) return res.status(404).json({ message: 'Пост не знайдено' });
        
        if (post.userId !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Ви не можете видалити чужий пост' });
        }

        await post.destroy();
        res.json({ message: 'Пост видалено' });
    } catch (error) { next(error); }
});

// ==========================================
// ГЛОБАЛЬНЕ ЛОГУВАННЯ ПОМИЛОК
// ==========================================
app.use((err, req, res, next) => {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} >> ${err.message}`);
    res.status(500).json({ message: "Внутрішня помилка сервера." });
});

// ==========================================
// ЗАПУСК СЕРВЕРА
// ==========================================
sequelize.sync({ alter: true })
    .then(() => {
        console.log('✔ БД успішно синхронізована!');
        app.listen(PORT, () => { console.log(`🚀 Сервер працює: http://localhost:${PORT}`); });
    })
    .catch(err => console.error('❌ Критична помилка БД:', err));