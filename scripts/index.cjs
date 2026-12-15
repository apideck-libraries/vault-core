
'use strict'

if (process.env.NODE_ENV === 'production') {
  module.exports = require('./react-vault.cjs.production.min.js')
} else {
  module.exports = require('./react-vault.cjs.development.js')
}
