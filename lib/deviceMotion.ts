type DeviceMotionPermissionResult = "granted" | "denied" | "prompt";

type DeviceMotionCtor = {
  requestPermission?: () => Promise<DeviceMotionPermissionResult>;
};

/** Safe access — iOS may hide DeviceMotionEvent on insecure http:// LAN previews. */
export function getDeviceMotionEvent(): DeviceMotionCtor | null {
  if (typeof window === "undefined") return null;
  const value = (window as Window & { DeviceMotionEvent?: DeviceMotionCtor })
    .DeviceMotionEvent;
  return value ?? null;
}

export function canUseDeviceMotion() {
  return getDeviceMotionEvent() !== null;
}

export async function requestDeviceMotionPermission(): Promise<boolean> {
  const DM = getDeviceMotionEvent();
  if (!DM) return false;

  try {
    if (typeof DM.requestPermission === "function") {
      const result = await DM.requestPermission();
      return result === "granted";
    }
    // Non-iOS browsers that expose the event typically need no prompt.
    return true;
  } catch {
    return false;
  }
}
