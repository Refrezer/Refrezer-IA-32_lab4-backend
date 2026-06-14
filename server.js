const express = require('express');
const sequelize = require('./config/database');
const User = require('./models/User');
const Post = require('./models/Post');

const app = express();
const PORT = 3000;

// Middleware для автоматической обработки JSON-данных в теле запросов
app.use(express.json());

// ==========================================
// НАСТРОЙКА СВЯЗЕЙ (ОДИН-КО-МНОГИМ / One-to-Many)
// ==========================================
// Один пользователь может иметь много постов
User.hasMany(Post, { foreignKey: 'userId', onDelete: 'CASCADE' });
// Каждый пост жестко принадлежит конкретному пользователю
Post.belongsTo(User, { foreignKey: 'userId' });

// ==========================================
// API МАРШРУТЫ ДЛЯ ПОЛЬЗОВАТЕЛЕЙ (USERS)
// ==========================================

// GET /users - Получить всех пользователей вместе с их постами (SQL JOIN под капотом)
app.get('/users', async (req, res) => {
    try {
        const users = await User.findAll({ include: Post });
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Ошибка при получении пользователей', error: error.message });
    }
});

// POST /users - Создать нового пользователя
app.post('/users', async (req, res) => {
    try {
        const { name, email } = req.body;
        const newUser = await User.create({ name, email });
        res.status(201).json({ message: 'Пользователь создан', user: newUser });
    } catch (error) {
        res.status(400).json({ message: 'Ошибка при создании пользователя', error: error.message });
    }
});

// ==========================================
// API МАРШРУТЫ ДЛЯ ПУБЛИКАЦИЙ (POSTS)
// ==========================================

// GET /posts - Получить все посты вместе с информацией об авторе
app.get('/posts', async (req, res) => {
    try {
        const posts = await Post.findAll({ include: User });
        res.json(posts);
    } catch (error) {
        res.status(500).json({ message: 'Ошибка при получении постов', error: error.message });
    }
});

// POST /posts - Создать новый пост для конкретного пользователя
app.post('/posts', async (req, res) => {
    try {
        const { title, content, userId } = req.body;
        
        // Проверяем, существует ли указанный пользователь перед созданием поста
        const userExists = await User.findByPk(userId);
        if (!userExists) {
            return res.status(404).json({ message: 'Указанный пользователь не найден в базе данных' });
        }

        const newPost = await Post.create({ title, content, userId });
        res.status(201).json({ message: 'Пост успешно опубликован', post: newPost });
    } catch (error) {
        res.status(400).json({ message: 'Ошибка при публикации поста', error: error.message });
    }
});

// PUT /posts/:id - Обновить заголовок или текст существующего поста
app.put('/posts/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { title, content } = req.body;

        const [updatedRows] = await Post.update({ title, content }, { where: { id } });
        
        if (updatedRows > 0) {
            const updatedPost = await Post.findByPk(id);
            res.json({ message: 'Данные поста обновлены', post: updatedPost });
        } else {
            res.status(404).json({ message: 'Пост с таким ID не найден' });
        }
    } catch (error) {
        res.status(400).json({ message: 'Ошибка при оновлении поста', error: error.message });
    }
});

// DELETE /posts/:id - Удалить пост из базы данных по его идентификатору
app.delete('/posts/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const deletedRows = await Post.destroy({ where: { id } });

        if (deletedRows > 0) {
            res.json({ message: 'Пост успешно удален из базы данных' });
        } else {
            res.status(404).json({ message: 'Пост не найден' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Ошибка при удалении поста', error: error.message });
    }
});

// ==========================================
// СИНХРОНИЗАЦИЯ С БД И ЗАПУСК СЕРВЕРА
// ==========================================
// { alter: true } автоматически обновляет структуру таблиц в PostgreSQL при изменении моделей в коде
sequelize.sync({ alter: true })
    .then(() => {
        console.log('✔ Все таблицы успешно синхронизированы с PostgreSQL!');
        app.listen(PORT, () => {
            console.log(`🚀 Сервер запущен и доступен по адресу: http://localhost:${PORT}`);
        });
    })
    .catch(err => {
        console.error('❌ Критическая ошибка при подключении или синхронизации с базой данных:', err);
    });