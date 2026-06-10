const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const User = sequelize.define('User', {
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false
  },
  role: {
    type: DataTypes.STRING,
    defaultValue: 'user'
  },
  refreshToken: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  // Нові поля для Лабораторної №3 (Email + Відновлення)
  isVerified: {
    type: DataTypes.BOOLEAN,
    defaultValue: false // Поки пошта не підтверджена — вхід закритий
  },
  emailToken: {
    type: DataTypes.STRING,
    allowNull: true
  },
  resetToken: {
    type: DataTypes.STRING,
    allowNull: true
  },
  resetTokenExpiry: {
    type: DataTypes.DATE,
    allowNull: true
  }
});

module.exports = User;