const path = require('node:path');

module.exports = {
  appId: 'com.wpmcounter.desktop',
  productName: 'WPM Counter',
  artifactName: 'WPM-Counter-Setup-${version}-${arch}.${ext}',
  directories: { output: 'dist' },
  npmRebuild: false,
  files: ['desktop.js', 'server.js', 'preload.js', 'updates.js', 'public/**/*', 'package.json'],
  asarUnpack: ['node_modules/uiohook-napi/**/*'],
  publish: [{ provider: 'github', owner: 'donritzt', repo: 'WPM-Counter' }],
  win: {
    target: ['nsis'],
    icon: path.join('public', 'wpm.ico'),
  },
  nsis: {
    perMachine: false,
    oneClick: false,
    allowToChangeInstallationDirectory: true,
  },
};
