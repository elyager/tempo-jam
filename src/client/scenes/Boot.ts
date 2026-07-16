import { Scene } from 'phaser';

export class Boot extends Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    // Keep Boot intentionally empty so the Reddit expanded view starts quickly.
  }

  create() {
    this.scene.start('Preloader');
  }
}
