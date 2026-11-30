import { useSyncExternalStore } from 'react';
import { engine } from '../engine/engine';

export const useEngine = () => useSyncExternalStore(engine.subscribe, engine.getSnapshot);
