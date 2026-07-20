export type Camera = Readonly<{
  x: number;
  y: number;
  z: number;
}>;

export type Point = Readonly<{
  x: number;
  y: number;
}>;

export type TransformMatrix = Readonly<{
  a: number;
  b: 0;
  c: 0;
  d: number;
  e: number;
  f: number;
}>;

const CSS_PRECISION = 1_024;

export const DEFAULT_CAMERA: Camera = Object.freeze({ x: 0, y: 0, z: 1 });

export function cameraToMatrix(camera: Camera): TransformMatrix {
  assertCamera(camera);

  return {
    a: camera.z,
    b: 0,
    c: 0,
    d: camera.z,
    e: roundForPaint(camera.x * camera.z),
    f: roundForPaint(camera.y * camera.z),
  };
}

export function cameraToCssTransform(camera: Camera): string {
  const matrix = cameraToMatrix(camera);
  return `matrix(${String(matrix.a)}, 0, 0, ${String(matrix.d)}, ${String(matrix.e)}, ${String(matrix.f)})`;
}

export function pageToScreen(point: Point, camera: Camera): Point {
  const matrix = cameraToMatrix(camera);
  return {
    x: roundForPaint(point.x * matrix.a + matrix.e),
    y: roundForPaint(point.y * matrix.d + matrix.f),
  };
}

export function screenToPage(point: Point, camera: Camera): Point {
  const matrix = cameraToMatrix(camera);
  return {
    x: (point.x - matrix.e) / matrix.a,
    y: (point.y - matrix.f) / matrix.d,
  };
}

export function roundForPaint(value: number): number {
  return Math.round(value * CSS_PRECISION) / CSS_PRECISION;
}

function assertCamera(camera: Camera): void {
  if (
    !Number.isFinite(camera.x) ||
    !Number.isFinite(camera.y) ||
    !Number.isFinite(camera.z) ||
    camera.z <= 0
  ) {
    throw new Error('A câmera deve conter coordenadas finitas e zoom positivo.');
  }
}
