
'use client';

import { useState, useMemo } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup } from 'firebase/firestore';
import type { CreditRecord, CustomerProfile } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Search, AlertCircle, Phone, Mail, Info, Clock, CheckCircle2 } from 'lucide-react';
import { subMonths, isBefore, parseISO, startOfDay } from 'date-fns';
import Image from 'next/image';

export default function DebtorsPublicPage() {
    const firestore = useFirestore();
    const [searchTerm, setSearchTerm] = useState('');

    // Fetch all credits and customers (publicly allowed in rules)
    const creditsQuery = useMemoFirebase(() => (firestore ? collectionGroup(firestore, 'credit_records') : null), [firestore]);
    const customersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'customer_profiles') : null), [firestore]);

    const { data: allCredits, isLoading: isLoadingCredits } = useCollection<CreditRecord>(creditsQuery);
    const { data: allCustomers, isLoading: isLoadingCustomers } = useCollection<CustomerProfile>(customersQuery);

    const isLoading = isLoadingCredits || isLoadingCustomers;

    // Filter logic
    const { publicDebtors, searchResult } = useMemo(() => {
        if (!allCredits || !allCustomers) return { publicDebtors: [], searchResult: null };

        const now = new Date();
        // Criterio: 6 meses después de "quitar" = 5 meses después de vencer (asumiendo 1 mes de plazo)
        const criticalMoraLimit = subMonths(now, 5);
        const customerMap = new Map(allCustomers.map(c => [c.id, c]));

        // 1. All debtors for public list (5 months post-due or more)
        const publicList = allCredits
            .filter(c => {
                if (c.isPaid || !c.dueDate) return false;
                const dueDate = parseISO(c.dueDate);
                // Si la fecha de vencimiento es anterior a hace 5 meses, ya pasaron 6 meses desde que se otorgó
                return isBefore(dueDate, criticalMoraLimit);
            })
            .map(credit => ({
                ...credit,
                customer: customerMap.get(credit.customerProfileId)
            }))
            .filter(item => !!item.customer);

        // 2. Specific search result
        let searchRes = null;
        if (searchTerm.trim().length > 4) {
            const cleanSearch = searchTerm.replace(/\D/g, '');
            const foundCustomer = allCustomers.find(c => 
                c.identityNumber.replace(/\D/g, '') === cleanSearch
            );
            if (foundCustomer) {
                const customerCredits = allCredits.filter(c => c.customerProfileId === foundCustomer.id && !c.isPaid);
                const totalDebt = customerCredits.reduce((acc, c) => acc + (c.remainingAmount ?? c.amount), 0);
                searchRes = {
                    customer: foundCustomer,
                    credits: customerCredits,
                    totalDebt
                };
            }
        }

        return { 
            publicDebtors: publicList.sort((a, b) => b.amount - a.amount),
            searchResult: searchRes 
        };
    }, [allCredits, allCustomers, searchTerm]);

    const formatCurrency = (v: number) => `L ${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

    return (
        <div className="min-h-screen bg-muted/30 pb-20">
            {/* Header / Banner */}
            <div className="bg-primary text-primary-foreground py-10 px-6 shadow-lg mb-8">
                <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-center gap-6">
                    <div className="bg-white p-2 rounded-lg shadow-inner">
                        <Image src="/logo.png" alt="Pulpería Yorleny Logo" width={80} height={80} className="rounded" />
                    </div>
                    <div>
                        <h1 className="text-3xl font-headline font-bold">Portal de Transparencia Crediticia</h1>
                        <p className="text-primary-foreground/80 font-sans">Pulpería Yorleny - Teupasenti, El Paraíso</p>
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto px-6 space-y-8">
                {/* Search Section */}
                <Card className="border-primary/20 shadow-md">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Search className="h-5 w-5 text-primary" />
                            Consultar mi Estado de Cuenta
                        </CardTitle>
                        <CardDescription>
                            Ingrese su número de Identidad o RTN para verificar su saldo actual con nosotros.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex gap-4">
                            <Input 
                                placeholder="Ej: 0715199012345" 
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="text-lg h-12 border-primary/30 focus:ring-primary"
                            />
                        </div>

                        {searchTerm.trim().length > 0 && searchTerm.trim().length < 5 && (
                            <p className="text-[10px] text-muted-foreground mt-2 italic">Escriba al menos 5 dígitos para buscar...</p>
                        )}

                        {searchResult && (
                            <div className="mt-6 p-6 rounded-xl border-2 border-primary/20 bg-primary/5 animate-in fade-in zoom-in duration-300">
                                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                    <div>
                                        <h3 className="text-xl font-bold text-primary">{searchResult.customer.fullName}</h3>
                                        <p className="text-sm text-muted-foreground">ID: {searchResult.customer.identityNumber}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-xs font-bold uppercase text-muted-foreground">Saldo Total Pendiente</p>
                                        <p className={`text-3xl font-black ${searchResult.totalDebt > 0 ? 'text-destructive' : 'text-green-600'}`}>
                                            {formatCurrency(searchResult.totalDebt)}
                                        </p>
                                    </div>
                                </div>
                                
                                {searchResult.credits.length > 0 ? (
                                    <div className="mt-4 pt-4 border-t border-primary/10">
                                        <p className="text-xs font-bold mb-3 uppercase tracking-widest text-primary flex items-center gap-2">
                                            <Clock className="h-3.5 w-3.5" /> Detalles de Deuda
                                        </p>
                                        <div className="grid gap-2">
                                            {searchResult.credits.map((c, i) => (
                                                <div key={i} className="flex justify-between items-center text-sm bg-background p-3 rounded-lg border shadow-sm">
                                                    <div className="flex flex-col">
                                                        <span className="font-medium">{c.description || 'Crédito por consumo'}</span>
                                                        <span className="text-[10px] text-muted-foreground">Ref: {c.saleId.substring(0,8)}</span>
                                                    </div>
                                                    <Badge variant="outline" className="border-primary/30 text-primary">Vence: {new Date(c.dueDate).toLocaleDateString('es-HN')}</Badge>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="mt-4 pt-4 border-t border-green-200 text-center py-4">
                                        <CheckCircle2 className="h-10 w-10 text-green-600 mx-auto mb-2" />
                                        <p className="font-bold text-green-700 text-lg">¡Usted se encuentra al día con sus pagos!</p>
                                        <p className="text-sm text-green-600">Gracias por ser un cliente responsable y preferir a Pulpería Yorleny.</p>
                                    </div>
                                )}
                            </div>
                        )}
                        {searchTerm.length > 4 && !searchResult && !isLoading && (
                            <div className="mt-4 p-4 text-center text-muted-foreground bg-muted rounded-lg border border-dashed">
                                No se encontró ningún cliente con ese número de identidad.
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Info Messages */}
                <div className="grid md:grid-cols-2 gap-4 font-sans">
                    <Card className="bg-amber-50 border-amber-200 border-l-4 border-l-amber-500">
                        <CardContent className="p-4 flex gap-4 items-start">
                            <Info className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                            <p className="text-sm text-amber-900 leading-relaxed">
                                Esta lista se alimenta de nuestra base de datos y cuando usted cancele su saldo pendiente <strong>su nombre desaparecerá de esta lista instantáneamente.</strong>
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="bg-blue-50 border-blue-200 border-l-4 border-l-blue-500">
                        <CardContent className="p-4 flex gap-4 items-start">
                            <AlertCircle className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                            <div className="text-sm text-blue-900 leading-relaxed">
                                <p className="font-bold mb-1">¿Error en la lista?</p>
                                <p>Si aparece en la lista y cree que fue un error por favor comunicarse a:</p>
                                <div className="flex flex-col gap-y-1 mt-2 font-bold">
                                    <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> Tels: 9351-6676 / 9821-8472</span>
                                    <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> Correo: galos.corpo@gmail.com</span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Public Debtors List (6 months taken / 5 months overdue) */}
                <Card className="shadow-2xl border-destructive/20 overflow-hidden bg-background">
                    <CardHeader className="bg-destructive/5 border-b border-destructive/10">
                        <CardTitle className="text-2xl font-headline text-destructive flex items-center gap-2">
                            <AlertCircle className="h-6 w-6" />
                            Listado Público de Morosidad Crítica
                        </CardTitle>
                        <CardDescription className="text-destructive/70 font-medium">
                            Clientes con facturas vencidas de hace 6 meses o más desde su otorgamiento.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow>
                                    <TableHead className="py-4 pl-6 font-bold uppercase text-[10px] tracking-widest">Nombre del Deudor</TableHead>
                                    <TableHead className="py-4 font-bold uppercase text-[10px] tracking-widest">Monto Pendiente</TableHead>
                                    <TableHead className="py-4 font-bold uppercase text-[10px] tracking-widest">Vencido desde el</TableHead>
                                    <TableHead className="py-4 text-right pr-6 font-bold uppercase text-[10px] tracking-widest">Estado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={i}><TableCell colSpan={4} className="py-6 px-6"><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                                    ))
                                ) : publicDebtors.length > 0 ? (
                                    publicDebtors.map((item, idx) => (
                                        <TableRow key={idx} className="hover:bg-destructive/5 transition-colors border-destructive/5">
                                            <TableCell className="font-bold py-5 pl-6 capitalize text-foreground/90">
                                                {item.customer?.fullName.toLowerCase()}
                                            </TableCell>
                                            <TableCell className="font-black text-destructive text-lg">
                                                {formatCurrency(item.remainingAmount ?? item.amount)}
                                            </TableCell>
                                            <TableCell className="font-medium text-muted-foreground">
                                                {new Date(item.dueDate).toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' })}
                                            </TableCell>
                                            <TableCell className="text-right pr-6">
                                                <Badge variant="destructive" className="animate-pulse px-3 py-1 uppercase tracking-tighter shadow-sm">
                                                    Mora Crítica
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={4} className="h-64 text-center text-muted-foreground italic font-sans">
                                            <div className="flex flex-col items-center gap-4">
                                                <CheckCircle2 className="h-16 w-16 text-green-200" />
                                                <p className="text-xl font-medium">No hay deudores en morosidad crítica registrados actualmente.</p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                    <CardFooter className="bg-muted/50 p-4 border-t text-[10px] text-muted-foreground uppercase tracking-widest flex justify-between items-center">
                        <span className="font-bold">Galo's Corp S.A. © {new Date().getFullYear()}</span>
                        <span className="bg-background px-2 py-1 rounded border border-border">Información Pública Obligatoria</span>
                    </CardFooter>
                </Card>
            </div>
        </div>
    );
}
