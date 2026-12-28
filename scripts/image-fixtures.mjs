import { createDeck, addImage, addText, addShape, addSlide, setSlidePaintOrder } from '../src/index.mjs';

export const pixelPNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
export const colorJPEG = '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjI4LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAABAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAGAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCegFpr/9k=';

export function imageDeck() {
  const deck = createDeck('Media');
  const first = deck.slides[0];
  const heading = addText(deck, first.id, 'Image layers', { x: 90, y: 100 });
  const shape = addShape(deck, first.id, 'ellipse', { x: 800, y: 230, width: 165, height: 165 });
  const pixel = addImage(deck, first.id, Buffer.from(pixelPNG, 'base64'), {
    name: '点.png', x: 80, y: 240, width: 240, height: 240,
  });
  const photo = addImage(deck, first.id, Buffer.from(colorJPEG, 'base64'), {
    name: 'Color.jpg', x: 600, y: 220, width: 800, height: 600, rotationDegrees: -12,
  });
  setSlidePaintOrder(deck, first.id, [photo.id, shape.id, pixel.id, heading.id]);
  const second = addSlide(deck, 'Reuse', {
    transition: { preset: 'morph', durationMS: 600, direction: 'left' },
  });
  addImage(deck, second.id, Buffer.from(colorJPEG, 'base64'), {
    name: 'Color.jpg', matchID: photo.matchID, x: 600, y: 180, width: 720, height: 540,
  });
  return deck;
}
