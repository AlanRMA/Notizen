import {
  cameraToCssTransform,
  cameraToMatrix,
  pageToScreen,
  screenToPage,
  type Camera,
  type Point,
} from './transform';

describe('transformação compartilhada', () => {
  const point: Point = { x: 287.25, y: -91.75 };

  it.each([0.1, 0.25, 0.5, 1, 1.5, 2, 4, 8])('mantém ida e volta alinhada em zoom %s', (z) => {
    const camera: Camera = { x: -132.125, y: 84.875, z };
    const screen = pageToScreen(point, camera);
    const restored = screenToPage(screen, camera);
    const screenAgain = pageToScreen(restored, camera);

    expect(Math.abs(screenAgain.x - screen.x)).toBeLessThan(0.001);
    expect(Math.abs(screenAgain.y - screen.y)).toBeLessThan(0.001);
  });

  it('produz a matriz absoluta especificada pelo contrato', () => {
    expect(cameraToMatrix({ x: 10, y: -5, z: 2 })).toEqual({
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 20,
      f: -10,
    });
    expect(cameraToCssTransform({ x: 10, y: -5, z: 2 })).toBe('matrix(2, 0, 0, 2, 20, -10)');
  });

  it('rejeita zoom inválido', () => {
    expect(() => cameraToMatrix({ x: 0, y: 0, z: 0 })).toThrow();
  });
});
