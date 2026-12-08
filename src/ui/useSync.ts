import { useSyncExternalStore } from 'react';
import { sync } from '../sync/controller';

export const useSync = () => useSyncExternalStore(sync.subscribe, sync.getSnapshot);
