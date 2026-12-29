
'use client';
import type { FC, PropsWithChildren } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  LayoutDashboard,
  Users,
  Boxes,
  UserCog,
  Calendar,
  Landmark,
  FileText,
  ShoppingCart,
  Settings,
  ClipboardCheck,
  Package,
  ShieldAlert,
  Monitor,
  Menu,
} from 'lucide-react';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarFooter,
} from '@/components/ui/sidebar';
import { usePathname, useRouter } from 'next/navigation';
import { navItems } from '@/lib/data';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useEffect, useState, useMemo, createContext, useContext } from 'react';
import { useAuth, useUser, useFirestore, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { signOut } from 'firebase/auth';
import { doc, getDoc, writeBatch, collection, query, where } from 'firebase/firestore';
import type { UserProfile, Branch, CashRegister, CashOpeningRecord } from '@/lib/types';
import type { User } from 'firebase/auth';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const icons: { [key: string]: FC<React.SVGProps<SVGSVGElement>> } = {
  LayoutDashboard,
  Users,
  Boxes,
  UserCog,
  Calendar,
  Landmark,
  FileText,
  ShoppingCart,
  Settings,
  ClipboardCheck,
  Package,
};

type CurrentUserContextType = {
  user: User | null;
  userProfile: UserProfile | null;
  isOwner: boolean;
  isManager: boolean;
  isLoading: boolean;
};

const CurrentUserContext = createContext<CurrentUserContextType | undefined>(undefined);

export function useCurrentDashboardUser() {
  const context = useContext(CurrentUserContext);
  if (context === undefined) {
    throw new Error('useCurrentDashboardUser must be used within a DashboardLayout');
  }
  return context;
}

type BranchContextType = {
    branches: Branch[];
    activeBranchId: string | null;
    setActiveBranchId: (id: string) => void;
    activeRegisterId: string | null;
    setActiveRegisterId: (id: string | null) => void;
    activeSession: CashOpeningRecord | null;
    isBranchLoading: boolean;
};

const BranchContext = createContext<BranchContextType | undefined>(undefined);

export function useBranch() {
    const context = useContext(BranchContext);
    if (!context) {
        throw new Error("useBranch must be used within a BranchProvider");
    }
    return context;
}

function BranchProvider({ children }: PropsWithChildren) {
    const { userProfile, isOwner, isManager, isLoading: isUserLoading } = useCurrentDashboardUser();
    const firestore = useFirestore();
    
    const branchesQuery = useMemoFirebase(() => (firestore && (isOwner || isManager) ? collection(firestore, 'branches') : null), [firestore, isOwner, isManager]);
    const { data: branches, isLoading: isBranchesLoading } = useCollection<Branch>(branchesQuery);

    const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
    const [activeRegisterId, setActiveRegisterId] = useState<string | null>(null);

    useEffect(() => {
        const saved = localStorage.getItem('galos_active_register');
        if (saved) setActiveRegisterId(saved);
    }, []);

    const handleSetRegister = (id: string | null) => {
        setActiveRegisterId(id);
        if (id) localStorage.setItem('galos_active_register', id);
        else localStorage.removeItem('galos_active_register');
    };

    const openingQuery = useMemoFirebase(() => (
        firestore && activeBranchId && activeRegisterId ? query(
            collection(firestore, 'cash_opening_records'), 
            where('branchId', '==', activeBranchId), 
            where('cashRegisterId', '==', activeRegisterId),
            where('status', '==', 'open')
        ) : null
    ), [firestore, activeBranchId, activeRegisterId]);
    const { data: openSessions } = useCollection<CashOpeningRecord>(openingQuery);

    const activeSession = useMemo(() => {
        if (!openSessions || openSessions.length === 0) return null;
        return [...openSessions].sort((a,b) => new Date(b.openingDate).getTime() - new Date(a.openingDate).getTime())[0];
    }, [openSessions]);

    useEffect(() => {
        if (isUserLoading) return;

        if (isOwner) {
            if (branches && branches.length > 0 && !activeBranchId) {
                setActiveBranchId(branches[0].id);
            }
        } else if (userProfile) {
            setActiveBranchId(userProfile.assignedBranchId);
        }
    }, [isOwner, userProfile, branches, isUserLoading]);

    const value = {
        branches: branches || [],
        activeBranchId,
        setActiveBranchId,
        activeRegisterId,
        setActiveRegisterId: handleSetRegister,
        activeSession,
        isBranchLoading: isUserLoading || isBranchesLoading,
    };

    return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

function BranchSelector() {
    const { branches, activeBranchId, setActiveBranchId, isBranchLoading, setActiveRegisterId } = useBranch();
    const { isOwner } = useCurrentDashboardUser();

    if (!isOwner) return null;
    if (isBranchLoading) return <Skeleton className="h-9 w-48" />;

    return (
        <div className="flex items-center gap-2">
            <Select value={activeBranchId || ''} onValueChange={(v) => { setActiveBranchId(v); setActiveRegisterId(null); }}>
                <SelectTrigger className="w-[180px] bg-background border-border text-foreground">
                    <SelectValue placeholder="Seleccionar Sucursal" />
                </SelectTrigger>
                <SelectContent>
                    {branches.length > 0 ? (
                        branches.map(branch => (
                            <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                        ))
                    ) : (
                        <SelectItem value="no-branches" disabled>No hay sucursales</SelectItem>
                    )}
                </SelectContent>
            </Select>
        </div>
    );
}

function useCurrentUser() {
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();

    const userProfileRef = useMemoFirebase(() => (firestore && user ? doc(firestore, 'users', user.uid) : null), [firestore, user]);
    const { data: userProfile, isLoading: isLoadingProfile } = useDoc<UserProfile>(userProfileRef);

    const ownerRoleRef = useMemoFirebase(() => (firestore && user ? doc(firestore, 'roles_owner', user.uid) : null), [firestore, user]);
    const { data: ownerRoleDoc, isLoading: isLoadingOwnerRole } = useDoc(ownerRoleRef);

    const managerRoleRef = useMemoFirebase(() => (firestore && user ? doc(firestore, 'roles_manager', user.uid) : null), [firestore, user]);
    const { data: managerRoleDoc, isLoading: isLoadingManagerRole } = useDoc(managerRoleRef);

    const isSuperAdmin = user?.email === 'jelsongalo9@gmail.com';
    const isOwnerInDB = ownerRoleDoc != null;
    const isManagerInDB = managerRoleDoc != null;
    const isOwner = isOwnerInDB || isSuperAdmin;
    const isManager = isManagerInDB;
    const isLoading = isUserLoading || isLoadingProfile || isLoadingOwnerRole || isLoadingManagerRole;

    return { user, userProfile, isOwner, isManager, isLoading, isSuperAdmin, isOwnerInDB };
}


export default function DashboardLayout({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const [isMounted, setIsMounted] = useState(false);
  const { user, userProfile, isOwner, isManager, isLoading, isSuperAdmin, isOwnerInDB } = useCurrentUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();

  const isDevelopment = process.env.NEXT_PUBLIC_FIREBASE_ENV === 'development' || (process.env.NODE_ENV === 'development' && !process.env.NEXT_PUBLIC_FIREBASE_ENV);

  useEffect(() => { setIsMounted(true); }, []);

  useEffect(() => {
    if (!isLoading && user && isOwner) {
      const restoreOwnerRole = async () => {
        if (!firestore) return;
        
        try {
          const userDocRef = doc(firestore, 'users', user.uid);
          const userDocSnap = await getDoc(userDocRef);
          
          if (!userDocSnap.exists()) {
            const batch = writeBatch(firestore);
            const branchesSnap = await getDoc(doc(firestore, 'branches', 'main'));
            if (!branchesSnap.exists()) {
                 batch.set(doc(firestore, 'branches', 'main'), {
                    id: 'main',
                    name: 'Sucursal Principal',
                    address: 'Teupasenti, El Paraíso',
                    createdAt: new Date().toISOString(),
                    createdBy: user.uid,
                    createdByName: 'Sistema (Auto)',
                 });
            }

            batch.set(userDocRef, {
              id: user.uid,
              email: user.email,
              firstName: isSuperAdmin ? 'Jelson' : (user.displayName?.split(' ')[0] || 'Dueño'),
              lastName: isSuperAdmin ? 'Galo' : (user.displayName?.split(' ')[1] || 'Galo\'s'),
              identityNumber: '0000-0000-00000',
              role: 'Owner',
              assignedBranchId: 'main',
              createdAt: new Date().toISOString(),
            });

            if (isSuperAdmin && !isOwnerInDB) {
                const ownerRoleRef = doc(firestore, 'roles_owner', user.uid);
                batch.set(ownerRoleRef, { userId: user.uid });
            }

            await batch.commit();
          }
        } catch (error) {
          console.error("Failed to restore owner role/profile:", error);
        }
      };
      restoreOwnerRole();
    }
  }, [isLoading, user, isOwner, isSuperAdmin, isOwnerInDB, firestore]);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [user, isLoading, router]);

  const visibleNavItems = useMemo(() => {
    return navItems.filter(item => {
      if (!item.roles) return true;
      if (isLoading) return false;
      let hasAccess = false;
      if (item.roles.includes('Owner') && isOwner) hasAccess = true;
      if (item.roles.includes('Manager') && isManager) hasAccess = true;
      return hasAccess;
    });
  }, [isOwner, isManager, isLoading]);
  
  if (isLoading || !user) {
    return <div className="flex h-screen items-center justify-center">Cargando Pulpería Yorleny...</div>;
  }
  
  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
      router.push('/login');
    }
  };

  const currentUserContextValue = { user, userProfile, isOwner, isManager, isLoading };

  return (
    <CurrentUserContext.Provider value={currentUserContextValue}>
      <BranchProvider>
        <SidebarProvider>
        <Sidebar>
            <SidebarHeader>
            <div className="flex items-center gap-3 p-4">
                <div className="bg-white p-1 rounded-md shadow-sm">
                    <Image src="/logo.png" alt="Logo" width={28} height={28} className="size-7" />
                </div>
                <h1 className="text-xl font-headline font-bold text-primary group-data-[collapsed=icon]:hidden tracking-wider">
                    PULPERÍA YORLENY
                </h1>
            </div>
            </SidebarHeader>
            <SidebarContent>
            <SidebarMenu>
                {visibleNavItems.map((item) => {
                const Icon = icons[item.icon];
                return (
                    <SidebarMenuItem key={item.label}>
                    <SidebarMenuButton
                        asChild
                        isActive={pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))}
                        tooltip={item.label}
                    >
                        <Link href={item.href}>
                        {Icon && <Icon />}
                        <span>{item.label}</span>
                        </Link>
                    </SidebarMenuButton>
                    </SidebarMenuItem>
                );
                })}
            </SidebarMenu>
            </SidebarContent>
            <SidebarFooter>
            {isMounted && user && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                    <div className="flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-sidebar-accent border border-transparent hover:border-sidebar-border transition-all">
                        <Avatar className="h-8 w-8 border border-sidebar-border">
                        <AvatarImage src={userProfile?.profilePictureUrl} alt={userProfile?.firstName || "User"} />
                        <AvatarFallback className="bg-primary/20 text-primary">{userProfile?.firstName?.[0] || user.email?.[0]}</AvatarFallback>
                        </Avatar>
                        <div className="overflow-hidden group-data-[collapsed=icon]:hidden">
                        <p className="truncate text-sm font-bold text-sidebar-foreground">{userProfile?.firstName ? `${userProfile.firstName} ${userProfile.lastName}` : "Galo's User"}</p>
                        <p className="truncate text-[10px] text-sidebar-foreground/50 uppercase tracking-tighter">{userProfile?.role || 'Empleado'}</p>
                        </div>
                    </div>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="right" align="start" className='font-body w-56'>
                    <DropdownMenuLabel>Gestión de Usuario</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                        <Link href={`/dashboard/employees/${user.uid}`}>Ver Mi Perfil</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                        Cerrar Sesión
                    </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
            </SidebarFooter>
        </Sidebar>
        <main className="flex-1 bg-muted/20">
            <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/80 backdrop-blur-md px-4 lg:px-6 shadow-sm">
                <SidebarTrigger />
                <div className="w-full flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <BranchSelector />
                    <SelectedRegisterIndicator />
                  </div>
                  <div className="flex items-center gap-4">
                    {isDevelopment && (
                        <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-300 gap-1.5 px-3 py-1 text-[10px] font-bold">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        DEVELOPMENT
                        </Badge>
                    )}
                  </div>
                </div>
            </header>
            <div className="p-4 lg:p-8">
                {children}
            </div>
        </main>
        </SidebarProvider>
      </BranchProvider>
    </CurrentUserContext.Provider>
  );
}

function SelectedRegisterIndicator() {
    const { activeRegisterId, activeSession, activeBranchId } = useBranch();
    const firestore = useFirestore();
    const registersQuery = useMemoFirebase(() => (
        firestore && activeBranchId ? query(collection(firestore, 'cash_registers'), where('branchId', '==', activeBranchId)) : null
    ), [firestore, activeBranchId]);
    const { data: registers } = useCollection<CashRegister>(registersQuery);

    const registerName = registers?.find(r => r.id === activeRegisterId)?.name;

    if (!activeRegisterId) return null;

    return (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/5 border border-primary/20 rounded-lg text-[10px] font-bold uppercase tracking-wider text-primary shadow-sm">
            <Monitor className="h-3.5 w-3.5" />
            <span>{registerName || 'Cargando...'}</span>
            <div className="h-3 w-[1px] bg-primary/20 mx-1" />
            {activeSession ? (
                <div className="flex items-center gap-1.5 text-green-600">
                    <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
                    ABIERTA
                </div>
            ) : (
                <div className="flex items-center gap-1.5 text-destructive font-black">
                    CERRADA
                </div>
            )}
        </div>
    );
}
