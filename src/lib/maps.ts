import type { Coords } from './events';

/** Most of Singapore on screen. */
export const SINGAPORE_REGION = { latitude: 1.3521, longitude: 103.8198, latitudeDelta: 0.35, longitudeDelta: 0.35 };

/** A street-level view around one spot. */
export const singleSpotRegion = (c: Coords) => ({ ...c, latitudeDelta: 0.012, longitudeDelta: 0.012 });
