'use client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { Branch, CashRegister } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { AddBranchDialog } from './components/add-branch-dialog';
import { EditBranchDialog } from './components/edit-branch-dialog';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { Pencil, AlertCircle, Monitor } from 'lucide-react';
import { useCurrentDashboardUser, useBranch } from '../layout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AddRegisterDialog } from './components/add-register-dialog';
import { Badge } from "@/components/ui/badge";

export default function SettingsPage() {
    const firestore = useFirestore();
    const { isOwner, isLoading: isUserLoading, userProfile } = useCurrentDashboardUser();
    const { activeBranchId } = useBranch();
    
    const branchesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'branches') : null), [firestore]);
    const { data: branches, isLoading: isBranchesLoading, refetch: refetchBranches } = useCollection<Branch>(branchesQuery);
    
    const registersQuery = useMemoFirebase(() => (firestore && activeBranchId ? query(collection(firestore, 'cash_registers'), where('branchId', '==', activeBranchId)) : null), [firestore, activeBranchId]);
    const { data: registers, isLoading: isRegistersLoading, refetch: refetchRegisters } = useCollection<CashRegister>(registersQuery);

    const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

    const isLoading = isUserLoading || isBranchesLoading || isRegistersLoading;

    if (!isUserLoading && !isOwner) {
        return (
            <div className="p-10">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Acceso Denegado</AlertTitle>
                    <AlertDescription>
                        Solo el propietario del negocio puede acceder a la configuración de sucursales y cajas.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    return (
        <div className="space-y-8">
            {!isLoading && !userProfile && (
                <Alert className="bg-amber-50 border-amber-200 text-amber-800">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <AlertTitle>Perfil Incompleto</AlertTitle>
                    <AlertDescription>
                        Detectamos que tiene el rol de Dueño pero no ha completado su perfil personal. 
                        Vaya a su perfil para completar su nombre y apellido.
                    </AlertDescription>
                </Alert>
            )}

            <div className="grid gap-6 md:grid-cols-2">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle className="text-2xl font-headline">Sucursales</CardTitle>
                            <CardDescription>Gestione las ubicaciones físicas.</CardDescription>
                        </div>
                        {!isLoading && <AddBranchDialog onSuccess={refetchBranches} />}
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {isBranchesLoading && Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
                            {!isBranchesLoading && branches?.map(branch => (
                                <div key={branch.id} className="flex items-center justify-between rounded-lg border p-4 hover:bg-muted/30 transition-colors">
                                    <div>
                                        <p className="font-semibold">{branch.name}</p>
                                        <p className="text-xs text-muted-foreground">{branch.address}</p>
                                    </div>
                                    <Button variant="ghost" size="icon" onClick={() => setEditingBranch(branch)}>
                                        <Pencil className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                            {!isBranchesLoading && (!branches || branches.length === 0) && (
                                <div className="text-center py-6 text-muted-foreground border border-dashed rounded-lg">
                                    No hay sucursales registradas.
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle className="text-2xl font-headline">Cajas Físicas</CardTitle>
                            <CardDescription>Configure las cajas registradoras de esta sucursal.</CardDescription>
                        </div>
                        {!isLoading && activeBranchId && <AddRegisterDialog branchId={activeBranchId} onSuccess={refetchRegisters} />}
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {!activeBranchId ? (
                                <p className="text-sm text-amber-600 italic">Seleccione una sucursal arriba para ver sus cajas.</p>
                            ) : (
                                <>
                                    {isRegistersLoading && Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
                                    {!isRegistersLoading && registers?.map(reg => (
                                        <div key={reg.id} className="flex items-center gap-4 rounded-lg border p-4 bg-muted/20">
                                            <div className="bg-primary/10 p-2 rounded-full">
                                                <Monitor className="h-5 w-5 text-primary" />
                                            </div>
                                            <div className="flex-1">
                                                <p className="font-semibold">{reg.name}</p>
                                                {reg.description && <p className="text-xs text-muted-foreground">{reg.description}</p>}
                                            </div>
                                            <Badge variant={reg.isActive ? "default" : "outline"}>
                                                {reg.isActive ? "Activa" : "Inactiva"}
                                            </Badge>
                                        </div>
                                    ))}
                                    {!isRegistersLoading && (!registers || registers.length === 0) && (
                                        <div className="text-center py-6 text-muted-foreground border border-dashed rounded-lg">
                                            No hay cajas registradas en esta sucursal.
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>

            <EditBranchDialog 
                open={!!editingBranch}
                onOpenChange={(isOpen) => !isOpen && setEditingBranch(null)}
                branch={editingBranch}
                onSuccess={() => {
                    refetchBranches();
                    setEditingBranch(null);
                }}
            />
        </div>
    );
}
