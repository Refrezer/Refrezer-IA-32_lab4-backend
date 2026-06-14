const express = require('express');
const morgan = require('morgan'); 
const winston = require('winston'); // Додаємо бібліотеку Winston
const multer = require('multer');

const app = express();
const PORT = 3000;

// Налаштування куди і як зберігати файли
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/'); // Файли будуть в папці uploads
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + '-' + file.originalname); // Додаємо час до імені файлу
    }
});

// Валідація файлів (JPG, PNG, PDF)
const fileFilter = (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('Неправильний формат файлу'), false);
    }
};

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 1024 * 1024 * 2 }, // Обмеження 2MB
    fileFilter: fileFilter 
});

// ==========================================
// ЗАВДАННЯ 5 та 9: Вимірювання часу відповіді
// ==========================================
app.use((req, res, next) => {
    const start = Date.now(); // Фіксуємо час початку запиту
    
    // Подія 'finish' спрацьовує, коли сервер повністю відправив відповідь
    res.on('finish', () => {
        const duration = Date.now() - start;
        // Записуємо в консоль та у файл логів через Winston
        console.log(`⏱ [Performance] ${req.method} ${req.url} оброблено за ${duration}ms`);
        logger.info(`[Performance] ${req.method} ${req.url} - ${duration}ms`);
    });
    
    next();
});

// ==========================================
// ЗАВДАННЯ 4 та 8: Моніторинг стану сервера
// ==========================================
app.get('/status', (req, res) => {
    const memory = process.memoryUsage();
    const uptime = process.uptime(); // Час роботи процесу в секундах
    
    res.json({
        message: "Статус сервера",
        uptime_seconds: Math.round(uptime),
        memoryUsage: {
            // Переводимо байти в Мегабайти для зручності читання
            rss: `${Math.round(memory.rss / 1024 / 1024)} MB (Загальна пам'ять)`,
            heapTotal: `${Math.round(memory.heapTotal / 1024 / 1024)} MB (Виділена)`,
            heapUsed: `${Math.round(memory.heapUsed / 1024 / 1024)} MB (Використана)`
        }
    });
});
// ==========================================
// ЗАВДАННЯ 3: Налаштування Winston (Логування у файл)
// ==========================================
const logger = winston.createLogger({
    level: 'info', // Мінімальний рівень логування
    format: winston.format.combine(
        winston.format.timestamp(), // Додаємо час до логів
        winston.format.json()       // Зберігаємо у форматі JSON
    ),
    transports: [
        // Записуємо всі логи у файл app.log
        new winston.transports.File({ filename: 'app.log' }) 
    ]
});

// Завантаження одного файлу
app.post('/upload', upload.single('file'), (req, res) => {
    res.json({ message: 'Файл успішно завантажено', file: req.file });
});

// Завантаження кількох файлів (до 5 штук)
app.post('/upload-multiple', upload.array('files', 5), (req, res) => {
    res.json({ message: 'Файли завантажено', files: req.files });
});
// ЗАВДАННЯ 2: Morgan (Логування HTTP-запитів у консоль)
app.use(morgan('dev')); 

// ==========================================
// МАРШРУТИ
// ==========================================
app.get('/', (req, res) => {
    // Реєструємо звичайну подію (info) у файл
    logger.info('Користувач відвідав головну сторінку /');
    res.send('Server is running. Ласкаво просимо до ЛР №4!');
});

// Створюємо штучну помилку для тестування
app.get('/error-test', (req, res) => {
    throw new Error('Ой! Це тестова критична помилка!');
});

// ==========================================
// ЗАВДАННЯ 4: Обробка помилок (Middleware)
// ==========================================
// Цей блок має бути в самому кінці, перед app.listen
app.use((err, req, res, next) => {
    // 1. Записуємо помилку у файл app.log (рівень error)
    logger.error(`Виникла помилка: ${err.message} - URL: ${req.url}`);
    
    // 2. Повертаємо користувачу JSON-відповідь з кодом 500
    res.status(500).json({ 
        error: "Внутрішня помилка сервера", 
        message: err.message 
    });
});

// Запуск сервера
app.listen(PORT, () => {
    console.log(`🚀 Сервер запущено на порту ${PORT}`);
    logger.info(`Сервер запущено на порту ${PORT}`);
});

