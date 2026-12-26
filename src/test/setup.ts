import '@testing-library/jest-dom/extend-expect';

// jsdom has no ResizeObserver, which Headless UI needs to open its menus
class ResizeObserverStub implements ResizeObserver {
  observe() {
    return undefined;
  }
  unobserve() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}
global.ResizeObserver ??= ResizeObserverStub;

// jsdom has no layout, so it does not scroll elements into view
if (typeof Element !== 'undefined') {
  Element.prototype.scrollIntoView = () => undefined;
}
