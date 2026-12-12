import base from './playwright.seguro.config.js'
export default {...base,use:{...base.use,browserName:'webkit',launchOptions:{}}}
