'use client';

import { useState, useMemo, useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where, writeBatch, doc } from 'firebase/firestore';
import type { CashFlowRecord, CashClosingRecord, CashOpeningRecord, CashRegister } from '@/lib/types';
import { useBranch, useCurrentDashboardUser } from '../layout';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Info, Clock, AlertTriangle, Monitor, MessageSquare, History, Banknote, Calculator, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { generateMovementReport, viewOrPrintMovementReport } from '@/lib/movement-report-generator';

const DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

const closingSchema = z.object({
  actualCashCounted: z.coerce.number().min(0, 'El monto no puede ser negativo.'),
  notes: z.string().optional(),
  denominations: z.record(z.string(), z.coerce.number().min(0)).default({}),
});

export default function ClosingPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { activeBranchId, isBranchLoading, branches } = useBranch();
    const { userProfile: currentUserProfile, isLoading: isUserLoading } = useCurrentDashboardUser();
    
    const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);

    // Fetch cash registers to choose which one to close
    const registersQuery = useMemoFirebase(() => (
        firestore && activeBranchId ? query(collection(firestore, 'cash_registers'), where('branchId', '==', activeBranchId)) : null
    ), [firestore, activeBranchId]);
    const { data: registers, isLoading: isLoadingRegisters } = useCollection<CashRegister>(registersQuery);

    // Fetch OPEN session for the selected register
    const openingQuery = useMemoFirebase(() => (
        firestore && activeBranchId && selectedRegisterId ? query(
            collection(firestore, 'cash_opening_records'), 
            where('branchId', '==', activeBranchId), 
            where('cashRegisterId', '==', selectedRegisterId),
            where('status', '==', 'open')
        ) : null
    ), [firestore, activeBranchId, selectedRegisterId]);
    const { data: openSessions, isLoading: isLoadingOpening, refetch: refetchOpening } = useCollection<CashOpeningRecord>(openingQuery);

    const activeSession = useMemo(() => {
        if (!openSessions || openSessions.length === 0) return null;
        return [...openSessions].sort((a,b) => new Date(b.openingDate).getTime() - new Date(a.openingDate).getTime())[0];
    }, [openSessions]);

    // Fetch movements for the active session
    const cashFlowQuery = useMemoFirebase(() => (
        firestore && activeBranchId && activeSession ? query(
            collection(firestore, 'cash_flow_records'), 
            where('branchId', '==', activeBranchId),
            where('cashRegisterId', '==', selectedRegisterId),
            where('recordDate', '>=', activeSession.openingDate)
        ) : null
    ), [firestore, activeBranchId, activeSession, selectedRegisterId]);
    const { data: cashFlowMovements, isLoading: isLoadingFlow } = useCollection<CashFlowRecord>(cashFlowQuery);

    const closingsHistoryQuery = useMemoFirebase(() => (
        firestore && activeBranchId ? query(collection(firestore, 'cash_closing_records'), where('branchId', '==', activeBranchId)) : null
    ), [firestore, activeBranchId]);
    const { data: closingsHistory, isLoading: isLoadingHistory, refetch: refetchHistory } = useCollection<CashClosingRecord>(closingsHistoryQuery);

    const sortedClosingsHistory = useMemo(() => {
        if (!closingsHistory) return [];
        return [...closingsHistory].sort((a, b) => new Date(b.closingDate).getTime() - new Date(a.closingDate).getTime());
    }, [closingsHistory]);

    const { systemExpectedCash, transactionsTotal, movementsList } = useMemo(() => {
        if (!cashFlowMovements || !activeSession) return { systemExpectedCash: 0, transactionsTotal: 0, movementsList: [] };
        
        const activeMovements = cashFlowMovements.filter(m => m.status !== 'annulled');
        const transactionsTotal = activeMovements.reduce((acc, m) => m.type === 'Income' ? acc + m.amount : acc - m.amount, 0);
        const systemExpectedCash = (activeSession.initialFund || 0) + transactionsTotal;

        return { systemExpectedCash, transactionsTotal, movementsList: activeMovements };
    }, [cashFlowMovements, activeSession]);

    const defaultDenoms = useMemo(() => {
        return DENOMINATIONS.reduce((acc, d) => ({ ...acc, [d.toString()]: 0 }), {});
    }, []);

    const form = useForm<z.infer<typeof closingSchema>>({
        resolver: zodResolver(closingSchema),
        defaultValues: { actualCashCounted: 0, notes: '', denominations: defaultDenoms },
    });

    // Watch denominations to calculate total in real time
    const watchedDenoms = useWatch({
        control: form.control,
        name: 'denominations'
    });

    const calculatedTotalFromDenoms = useMemo(() => {
        if (!watchedDenoms) return 0;
        return DENOMINATIONS.reduce((acc, denom) => {
            const qty = Number(watchedDenoms[denom.toString()]) || 0;
            return acc + (denom * qty);
        }, 0);
    }, [watchedDenoms]);

    // Sync total contado with the main field
    useEffect(() => {
        form.setValue('actualCashCounted', calculatedTotalFromDenoms, { shouldValidate: true });
    }, [calculatedTotalFromDenoms, form]);

    const difference = (Number(form.watch('actualCashCounted')) || 0) - systemExpectedCash;
    const isNoteMandatory = Math.abs(difference) > 1.00;

    const onSubmit = async (values: z.infer<typeof closingSchema>) => {
        if (!firestore || !activeSession || !selectedRegisterId || !currentUserProfile) return;
        if (isNoteMandatory && !values.notes?.trim()) {
            toast({ variant: 'destructive', title: 'Justificación Requerida', description: 'La diferencia es considerable.' });
            return;
        }

        setIsSubmitting(true);
        try {
            const batch = writeBatch(firestore);
            const closingRef = doc(collection(firestore, 'cash_closing_records'));

            const newClosing: Omit<CashClosingRecord, 'id'> = {
                branchId: activeBranchId!,
                cashRegisterId: selectedRegisterId,
                openingDate: activeSession.openingDate,
                closingDate: new Date().toISOString(),
                closedByUserId: currentUserProfile.id,
                closedByUserName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                initialFund: activeSession.initialFund,
                systemExpectedCash,
                actualCashCounted: values.actualCashCounted,
                difference,
                notes: values.notes,
                relatedCashFlowIds: movementsList.map(m => m.id),
                denominations: values.denominations,
            };

            batch.set(closingRef, { ...newClosing, id: closingRef.id });
            batch.update(doc(firestore, 'cash_opening_records', activeSession.id), { status: 'closed', closingId: closingRef.id });

            await batch.commit();
            toast({ title: 'Caja Cerrada Exitosamente' });
            form.reset();
            refetchOpening();
            refetchHistory();
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handlePrintCurrentReport = () => {
        if (!activeSession || !currentUserProfile || !activeBranchId || !cashFlowMovements) return;
        setIsPrinting(true);
        try {
            const branchName = branches.find(b => b.id === activeBranchId)?.name || 'Sucursal';
            const registerName = registers?.find(r => r.id === selectedRegisterId)?.name || 'N/A';
            const userName = `${currentUserProfile.firstName} ${currentUserProfile.lastName}`;
            const dataUrl = generateMovementReport(cashFlowMovements, activeSession.initialFund, registerName, userName, branchName);
            viewOrPrintMovementReport(dataUrl);
        } catch (e) {
            console.error(e);
        } finally {
            setIsPrinting(false);
        }
    };

    const formatCurrency = (v: number) => `L ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    if (isBranchLoading || isUserLoading) return <div className="p-6"><Skeleton className="h-96 w-full" /></div>;

    return (
        <Tabs defaultValue="perform-closing" className="space-y-4">
            <TabsList>
                <TabsTrigger value="perform-closing">Cerrar Terminal</TabsTrigger>
                <TabsTrigger value="history" className="gap-2"><History className="h-4 w-4" /> Historial de Arqueos</TabsTrigger>
            </TabsList>

            <TabsContent value="perform-closing" className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Seleccione Terminal para Arqueo</CardTitle>
                        <CardDescription>Elija la caja física que desea cerrar.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex gap-4 items-center">
                            <Monitor className="h-5 w-5 text-muted-foreground" />
                            <Select value={selectedRegisterId || ''} onValueChange={setSelectedRegisterId}>
                                <SelectTrigger className="w-[300px]">
                                    <SelectValue placeholder="Seleccionar terminal..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {registers?.map(r => (
                                        <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </CardContent>
                </Card>

                {selectedRegisterId && !activeSession && !isLoadingOpening && (
                    <Alert>
                        <Info className="h-4 w-4" />
                        <AlertTitle>Caja ya está cerrada</AlertTitle>
                        <AlertDescription>No hay ninguna sesión abierta en esta terminal para realizar arqueo.</AlertDescription>
                    </Alert>
                )}

                {activeSession && (
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-6 md:grid-cols-2">
                            <div className="space-y-6">
                                <Card className="border-primary/20 bg-primary/5">
                                    <CardHeader className="flex flex-row items-center justify-between space-y-0">
                                        <div>
                                            <CardTitle className="text-lg">Resumen de Terminal: {registers?.find(r => r.id === selectedRegisterId)?.name}</CardTitle>
                                            <CardDescription>Sesión iniciada por {activeSession.openedByUserName} el {new Date(activeSession.openingDate).toLocaleString('es-HN')}</CardDescription>
                                        </div>
                                        <Button variant="outline" size="sm" type="button" onClick={handlePrintCurrentReport} disabled={isPrinting}>
                                            {isPrinting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileText className="h-4 w-4 mr-2" />}
                                            Imprimir Movimientos
                                        </Button>
                                    </CardHeader>
                                    <CardContent className="space-y-3">
                                        <div className="flex justify-between"><span>Fondo Inicial:</span><span className="font-bold">{formatCurrency(activeSession.initialFund)}</span></div>
                                        <div className="flex justify-between"><span>Movimientos de Turno:</span><span className={transactionsTotal >= 0 ? "text-green-600 font-bold" : "text-red-600 font-bold"}>{transactionsTotal >= 0 ? '+' : ''}{formatCurrency(transactionsTotal)}</span></div>
                                        <div className="flex justify-between border-t pt-2 text-xl font-bold"><span>Total Esperado:</span><span className="text-primary">{formatCurrency(systemExpectedCash)}</span></div>
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader className="flex flex-row items-center gap-2">
                                        <Calculator className="h-5 w-5 text-primary" />
                                        <CardTitle>Conteo por Denominación</CardTitle>
                                    </CardHeader>
                                    <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                        {DENOMINATIONS.map(denom => (
                                            <div key={denom} className="space-y-1">
                                                <Label className="text-[10px] font-bold text-muted-foreground uppercase">Billetes L {denom}</Label>
                                                <div className="relative">
                                                    <Banknote className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground opacity-50" />
                                                    <FormField
                                                        control={form.control}
                                                        name={`denominations.${denom}`}
                                                        render={({ field }) => (
                                                            <FormControl>
                                                                <Input 
                                                                    type="number" 
                                                                    min={0}
                                                                    className="pl-8 h-9 text-xs" 
                                                                    placeholder="0"
                                                                    {...field}
                                                                    value={field.value ?? 0}
                                                                    onChange={(e) => field.onChange(Number(e.target.value) || 0)}
                                                                />
                                                            </FormControl>
                                                        )}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </CardContent>
                                    <CardFooter className="bg-muted/30 p-4 border-t flex justify-between">
                                        <span className="text-sm font-bold uppercase">Total Contado:</span>
                                        <span className="text-lg font-black text-primary">{formatCurrency(calculatedTotalFromDenoms)}</span>
                                    </CardFooter>
                                </Card>
                            </div>

                            <div className="space-y-6">
                                <Card>
                                    <CardHeader><CardTitle>Finalizar Arqueo</CardTitle></CardHeader>
                                    <CardContent className="space-y-4">
                                        <FormField
                                            control={form.control}
                                            name="actualCashCounted"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Efectivo Total Contado (L)</FormLabel>
                                                    <FormControl><Input type="number" step="0.01" className="text-2xl h-14 font-bold bg-muted/20" {...field} readOnly /></FormControl>
                                                    <p className="text-[10px] text-muted-foreground">Este valor se calcula automáticamente desde el conteo de billetes.</p>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="notes"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Notas / Justificación {isNoteMandatory && <span className="text-destructive font-bold">(OBLIGATORIA)</span>}</FormLabel>
                                                    <FormControl><Textarea placeholder="Explique diferencias o novedades..." {...field} /></FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </CardContent>
                                    <CardFooter className="flex-col gap-4">
                                        <div className={`w-full flex justify-between p-3 rounded-lg text-lg font-bold ${Math.abs(difference) <= 1.01 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                            <span>Diferencia:</span>
                                            <span>{formatCurrency(difference)}</span>
                                        </div>
                                        <Button type="submit" className="w-full h-12" disabled={isSubmitting}>
                                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            CERRAR SESIÓN DE CAJA
                                        </Button>
                                    </CardFooter>
                                </Card>

                                <Card>
                                    <CardHeader><CardTitle>Últimos Movimientos</CardTitle></CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-[300px]">
                                            <Table>
                                                <TableHeader><TableRow><TableHead>Descripción</TableHead><TableHead className="text-right">Monto</TableHead></TableRow></TableHeader>
                                                <TableBody>
                                                    {movementsList.map(m => (
                                                        <TableRow key={m.id}>
                                                            <TableCell className="text-xs">
                                                                <div className="font-medium">{m.description}</div>
                                                                <div className="text-[10px] text-muted-foreground">{m.createdByName} - {new Date(m.recordDate).toLocaleTimeString()}</div>
                                                            </TableCell>
                                                            <TableCell className={`text-right font-bold ${m.type === 'Income' ? 'text-green-600' : 'text-red-600'}`}>
                                                                {m.type === 'Income' ? '+' : '-'}{m.amount.toFixed(2)}
                                                            </TableCell>
                                                        </TableRow>
                                                    ))}
                                                    {movementsList.length === 0 && <TableRow><TableCell colSpan={2} className="text-center py-10 italic opacity-50">Sin movimientos.</TableCell></TableRow>}
                                                </TableBody>
                                            </Table>
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                            </div>
                        </form>
                    </Form>
                )}
            </TabsContent>

            <TabsContent value="history">
                <Card>
                    <CardHeader>
                        <CardTitle>Bitácora Histórica de Arqueos</CardTitle>
                        <CardDescription>Resumen detallado de aperturas y cierres de terminales.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="text-[10px] uppercase">Caja / Responsable</TableHead>
                                    <TableHead className="text-[10px] uppercase">Horarios</TableHead>
                                    <TableHead className="text-right text-[10px] uppercase">Apertura</TableHead>
                                    <TableHead className="text-right text-[10px] uppercase">Esperado</TableHead>
                                    <TableHead className="text-right text-[10px] uppercase">Contado</TableHead>
                                    <TableHead className="text-right text-[10px] uppercase">Dif.</TableHead>
                                    <TableHead className="text-[10px] uppercase">Notas</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sortedClosingsHistory.map(c => (
                                    <TableRow key={c.id} className="hover:bg-muted/50">
                                        <TableCell>
                                            <div className="font-bold text-sm">{registers?.find(r => r.id === c.cashRegisterId)?.name || 'N/A'}</div>
                                            <div className="text-[10px] text-muted-foreground">{c.closedByUserName}</div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex flex-col gap-1">
                                                <div className="flex items-center gap-1 text-[10px] text-green-600 font-bold">
                                                    <Clock className="h-2.5 w-2.5" /> 
                                                    {new Date(c.openingDate).toLocaleString('es-HN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                                                </div>
                                                <div className="flex items-center gap-1 text-[10px] text-amber-600 font-bold">
                                                    <Clock className="h-2.5 w-2.5" /> 
                                                    {new Date(c.closingDate).toLocaleString('es-HN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right font-mono text-xs">{formatCurrency(c.initialFund || 0)}</TableCell>
                                        <TableCell className="text-right font-mono text-xs font-bold">{formatCurrency(c.systemExpectedCash)}</TableCell>
                                        <TableCell className="text-right font-mono text-xs font-bold text-primary">{formatCurrency(c.actualCashCounted)}</TableCell>
                                        <TableCell className={`text-right font-mono text-xs font-bold ${Math.abs(c.difference) > 1 ? 'text-destructive bg-destructive/5' : 'text-green-600'}`}>
                                            {c.difference > 0 ? '+' : ''}{formatCurrency(c.difference)}
                                        </TableCell>
                                        <TableCell className="max-w-[150px]">
                                            {c.notes ? (
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <div className="flex items-center gap-1 text-[10px] italic text-muted-foreground truncate cursor-help">
                                                                <MessageSquare className="h-3 w-3 shrink-0" />
                                                                <span>{c.notes}</span>
                                                            </div>
                                                        </TooltipTrigger>
                                                        <TooltipContent className="max-w-xs">
                                                            <p className="text-[10px]">{c.notes}</p>
                                                        </TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                            ) : '-'}
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {sortedClosingsHistory.length === 0 && (
                                    <TableRow><TableCell colSpan={7} className="text-center py-10 text-muted-foreground italic">No hay historial de cierres registrado.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </TabsContent>
        </Tabs>
    );
}
