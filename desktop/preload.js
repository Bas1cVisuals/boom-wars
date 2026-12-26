'use strict';
// Safe minimal preload bridge for Boom Wars desktop (no Node APIs exposed).
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('boomWarsNative', {
  platform: 'windows',
  isNative: true
});
