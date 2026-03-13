const db = require('../database/models').default
const tokenGenerator = require('../helpers/tokenGenerator')
const jwt = require('jsonwebtoken')

const { User, BlacklistedToken } = db
const { generateJWT } = tokenGenerator

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body

    const user = await User.findByEmail(email)
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      })
    }

    const isPasswordValid = await user.comparePassword(password)
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      })
    }

    await user.update({ lastLoginAt: new Date() })
    const token = generateJWT({ id: user.id })

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user,
        token
      }
    })
  } catch (error) {
    next(error)
  }
}

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body
    const user = req.user

    const isCurrentPasswordValid = await user.comparePassword(currentPassword)
    if (!isCurrentPasswordValid) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      })
    }

    await user.update({ password: newPassword })

    res.status(200).json({
      success: true,
      message: 'Password changed successfully'
    })
  } catch (error) {
    next(error)
  }
}

const logout = async (req, res, next) => {
  try {
    const token = req.token
    const user = req.user

    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'No token provided'
      })
    }

    const decoded = jwt.decode(token)
    const expiresAt = new Date(decoded.exp * 1000)

    await BlacklistedToken.create({
      token,
      userId: user.id,
      expiresAt,
      reason: 'logout'
    })

    res.status(200).json({
      success: true,
      message: 'Logout successful'
    })
  } catch (error) {
    next(error)
  }
}

module.exports = {
  login,
  logout,
  changePassword
}
