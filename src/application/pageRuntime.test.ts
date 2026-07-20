import { CameraChannel, type CameraController } from './pageRuntime';

describe('CameraChannel', () => {
  it('publica apenas mudanças absolutas de câmera', () => {
    const channel = new CameraChannel();
    const listener = vi.fn();
    const unsubscribe = channel.subscribe(listener);

    channel.publish({ x: 0, y: 0, z: 1 });
    channel.publish({ x: -20, y: 15, z: 2 });
    unsubscribe();
    channel.publish({ x: -40, y: 20, z: 2 });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith({ x: -20, y: 15, z: 2 });
  });

  it('delega navegação ao controlador da engine', () => {
    const channel = new CameraChannel();
    const panBy = vi.fn();
    const zoomAt = vi.fn();
    const zoomBy = vi.fn();
    const reset = vi.fn();
    const setCamera = vi.fn();
    const controller: CameraController = {
      setCamera,
      panBy,
      zoomAt,
      zoomBy,
      reset,
    };
    const detach = channel.attachController(controller);

    channel.setCamera({ x: -4, y: 8, z: 0.75 });
    channel.panBy(12, -8);
    channel.zoomAt(20, { x: 100, y: 80 });
    channel.zoomBy(1.2);
    channel.reset();

    expect(setCamera).toHaveBeenCalledWith({ x: -4, y: 8, z: 0.75 });
    expect(panBy).toHaveBeenCalledWith(12, -8);
    expect(zoomAt).toHaveBeenCalledWith(8, { x: 100, y: 80 });
    expect(zoomBy).toHaveBeenCalledWith(1.2);
    expect(reset).toHaveBeenCalledOnce();

    detach();
    channel.panBy(10, 20);
    expect(channel.current).toEqual({ x: -10, y: -20, z: 1 });
  });
});
