const express = require('express')
const router = express.Router()

const authController = require('../controllers/authController')
const { auth } = require('../middlewares/auth')
const { handleValidationErrors } = require('../middlewares/validation')
const { loginValidation, changePasswordValidation } = require('./validations/auth')

router.post('/login', loginValidation, handleValidationErrors, authController.login)
router.post('/logout', auth, authController.logout)
router.post('/change-password', auth, changePasswordValidation, handleValidationErrors, authController.changePassword)

module.exports = router
