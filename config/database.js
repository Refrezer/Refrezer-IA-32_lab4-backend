const { Sequelize } = require('sequelize');

// Настраиваем Sequelize на работу с локальным файлом (SQLite)
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: './database.sqlite', // Файл базы данных появится прямо в папке проекта
  logging: false // Отключаем спам SQL-запросов в консоли
});

module.exports = sequelize;