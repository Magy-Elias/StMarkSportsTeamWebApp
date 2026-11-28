'use client';

import { createContext, useContext } from 'react';
import { isAdmin, type Viewer } from '@/lib/roles';

// Makes the logged-in account (and its role) available to client components.
// Hiding buttons here is only for a clean UI; the database rules decide what
// each role can really do.

const ViewerContext = createContext<Viewer | null>(null);

export default function ViewerProvider({ viewer, children }: { viewer: Viewer | null; children: React.ReactNode }) {
  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}

export const useViewer = () => useContext(ViewerContext);
export const useIsAdmin = () => isAdmin(useContext(ViewerContext));
