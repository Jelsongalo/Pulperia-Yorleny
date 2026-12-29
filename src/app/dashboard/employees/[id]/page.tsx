'use client';

import { useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, updateDoc, collection, writeBatch, query, where, setDoc, collectionGroup, getDocs, arrayUnion } from 'firebase/firestore';
import type { UserProfile, PaymentRecord, CashFlowRecord, CustomerProfile, CreditRecord, ProfileNote } from '@/lib/types';

import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Mail, Phone, Briefcase, Building, FileText, Loader2, AlertTriangle, ShieldAlert, ShoppingBag, Users, UserX, IdCard } from 'lucide-react';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AddPaymentDialog } from '../components/add-payment-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { EmployeeNotes } from '../components/employee-notes';
import { Progress } from '@/components/ui/progress';
import { AddAdvanceDialog } from '../components/add-advance-dialog';
import { generatePaymentReceiptDataUrl, viewOrPrintPaymentReceipt } from '@/lib/payment-receipt-generator';
import { Badge } from '@/components/ui/badge';
import { isBefore, parseISO } from 'date-fns';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const profileFormSchema = z.object({
    firstName: z.string().min(1, 'El nombre es requerido.'),
    lastName: z.string().min(1, 'El apellido es requerido.'),
    phoneNumber: z.string().optional(),
    profilePictureUrl: z.string().url('Debe ser un URL válida.').optional().or(z.literal('')),
    role: z.enum(['Seller', 'Manager', 'Owner']),
    assignedBranchId: z.string().min(1, 'Debe asignar una sucursal.'), 
    salary: z.coerce.number().min(0, "El salario no puede ser negativo.").optional(),
    paymentDayOfMonth: z.coerce.number().min(1).max(31).optional(),
});

export default function EmployeeProfilePage() {
    const params = useParams();
    const employeeId = params.id as string;
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isMounted, setIsMounted] = useState(false);
    const [generatingReceiptId, setGeneratingReceiptId] = useState<string | null>(null);

    useEffect(() => { setIsMounted(true) }, []);

    const { user, userProfile: currentUserProfile, isOwner, isManager, isLoading: isLoadingCurrentUser } = useCurrentDashboardUser();
    const { branches, isBranchLoading } = useBranch();
    
    const employeeDocRef = useMemoFirebase(() => (firestore && employeeId ? doc(firestore, 'users', employeeId) : null), [firestore, employeeId]);
    const { data: employee, isLoading: isLoadingEmployee, refetch: refetchEmployee } = useDoc<UserProfile>(employeeDocRef);
    
    const paymentsQuery = useMemoFirebase(() => (firestore && employeeId ? collection(firestore, `users/${employeeId}/payment_records`) : null), [firestore, employeeId]);
    const { data: paymentRecords, isLoading: isLoadingPayments, refetch: refetchPayments } = useCollection<PaymentRecord>(paymentsQuery);

    const advancesQuery = useMemoFirebase(() => (firestore && employeeId ? query(collection(firestore, 'cash_flow_records'), where('employeeId', '==', employeeId), where('isSalaryAdvance', '==', true)) : null), [firestore, employeeId]);
    const { data: advances, isLoading: isLoadingAdvances, refetch: refetchAdvances } = useCollection<CashFlowRecord>(advancesQuery);

    // Cross-Sync: Check if employee is also a customer
    const customerMatchQuery = useMemoFirebase(() => (firestore && employee?.identityNumber ? query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', employee.identityNumber)) : null), [firestore, employee?.identityNumber]);
    const { data: matchedCustomers, isLoading: isLoadingCustomerMatch } = useCollection<CustomerProfile>(customerMatchQuery);
    
    const customerCreditsQuery = useMemoFirebase(() => (firestore ? collectionGroup(firestore, 'credit_records') : null), [firestore]);
    const { data: allCredits } = useCollection<CreditRecord>(customerCreditsQuery);

    const customerStatus = useMemo(() => {
        if (!employee?.identityNumber || !matchedCustomers || !allCredits) return null;
        
        const customerProfiles = matchedCustomers.filter(c => !c.isDeleted);
        if (customerProfiles.length === 0) return null;

        const customerIds = customerProfiles.map(c => c.id);
        const credits = allCredits.filter(cr => customerIds.includes(cr.customerProfileId));
        
        const unpaid = credits.filter(c => !c.isPaid);
        const totalDebt = unpaid.reduce((acc, c) => acc + c.amount, 0);
        const delinquent = unpaid.some(c => isBefore(parseISO(c.dueDate), new Date()));

        return {
            isCustomer: true,
            totalDebt,
            isDelinquent: delinquent,
            customerProfileId: customerProfiles[0].id
        };
    }, [employee?.identityNumber, matchedCustomers, allCredits]);

    const outstandingAdvances = useMemo(() => advances?.filter(a => !a.processedInPaymentId) || [], [advances]);
    const totalAdvances = useMemo(() => outstandingAdvances.reduce((acc, adv) => acc + adv.amount, 0), [outstandingAdvances]);
    
    const form = useForm<z.infer<typeof profileFormSchema>>({
        resolver: zodResolver(profileFormSchema),
        defaultValues: {
            firstName: '', lastName: '', phoneNumber: '', profilePictureUrl: '',
            role: 'Seller', assignedBranchId: '', salary: 0, paymentDayOfMonth: 1,
        }
    });
    
    useEffect(() => {
        if (employee) {
            form.reset({
                firstName: employee.firstName || '',
                lastName: employee.lastName || '',
                phoneNumber: employee.phoneNumber || '',
                profilePictureUrl: employee.profilePictureUrl || '',
                role: employee.role || 'Seller',
                assignedBranchId: employee.assignedBranchId || 'main',
                salary: employee.salary || 0,
                paymentDayOfMonth: employee.paymentDayOfMonth || 1,
            });
        } else if (user && user.uid === employeeId) {
            form.reset({
                firstName: user.displayName?.split(' ')[0] || '',
                lastName: user.displayName?.split(' ')[1] || '',
                role: isOwner ? 'Owner' : 'Seller',
                assignedBranchId: 'main',
            });
        }
    }, [employee, user, employeeId, isOwner, form]);

    const canEdit = useMemo(() => {
        if (!user || (!employee && user.uid !== employeeId)) return false;
        if (employee?.isDeleted) return false;
        return isOwner || isManager || user.uid === employeeId;
    }, [user, employee, employeeId, isOwner, isManager]);
    
    const canManageSensitive = useMemo(() => (isOwner || isManager) && !employee?.isDeleted, [isOwner, isManager, employee?.isDeleted]);

    async function onSubmit(values: z.infer<typeof profileFormSchema>) {
        if (!firestore || !user) return;

        try {
            const employeeRef = doc(firestore, 'users', employeeId);
            const batch = writeBatch(firestore);
            const now = new Date().toISOString();
            
            const auditId = user.uid;
            const auditName = currentUserProfile ? `${currentUserProfile.firstName} ${currentUserProfile.lastName}` : (user.displayName || user.email || 'Admin');

            const updateData: any = {
                id: employeeId,
                firstName: values.firstName, 
                lastName: values.lastName, 
                phoneNumber: values.phoneNumber,
                profilePictureUrl: values.profilePictureUrl, 
                updatedAt: now,
                updatedBy: auditId,
                updatedByName: auditName,
            };

            if (canManageSensitive) {
                 if (employee && values.role !== employee.role) {
                    const oldRoleRef = doc(firestore, `roles_${employee.role.toLowerCase()}`, employeeId);
                    batch.delete(oldRoleRef);
                    const newRoleRef = doc(firestore, `roles_${values.role.toLowerCase()}`, employeeId);
                    batch.set(newRoleRef, { userId: employeeId });
                    updateData.role = values.role;
                } else if (!employee) {
                    const roleRef = doc(firestore, `roles_${values.role.toLowerCase()}`, employeeId);
                    batch.set(roleRef, { userId: employeeId });
                    updateData.role = values.role;
                    updateData.email = user.email;
                    updateData.createdAt = now;
                }
                updateData.assignedBranchId = values.assignedBranchId;
                updateData.salary = values.salary;
                updateData.paymentDayOfMonth = values.paymentDayOfMonth;
            }
            
            batch.set(employeeRef, updateData, { merge: true });
            await batch.commit();
    
            toast({ title: 'Perfil Actualizado', description: 'La información del empleado ha sido guardada.' });
            refetchEmployee();
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error al actualizar', description: error.message });
        }
    }

    const handleViewReceipt = async (payment: PaymentRecord) => {
        if (!employee) return;
        setGeneratingReceiptId(payment.id);
        try {
            const receiptUrl = await generatePaymentReceiptDataUrl(payment, employee);
            viewOrPrintPaymentReceipt(receiptUrl, false);
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar el recibo.' });
        } finally {
            setGeneratingReceiptId(null);
        }
    }

    const onActionSuccess = () => {
        refetchEmployee();
        refetchPayments();
        refetchAdvances();
    }

    const isLoading = isLoadingEmployee || isLoadingCurrentUser || isBranchLoading || isLoadingPayments || isLoadingAdvances || isLoadingCustomerMatch;
    const branchName = branches.find(b => b.id === employee?.assignedBranchId)?.name || 'N/A';
    const formatCurrency = (value?: number) => `L ${(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const formatDate = (date?: Date | string) => {
        if (!date) return 'No especificada';
        const d = typeof date === 'string' ? new Date(date) : date;
        if (isNaN(d.getTime())) return 'Fecha inválida';
        return d.toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' });
    }

    const salary = employee?.salary || 0;
    const advancePercentage = salary > 0 ? (totalAdvances / salary) * 100 : 0;

    return (
        <div className="space-y-6">
            <div><Button asChild variant="outline" size="sm"><Link href="/dashboard/employees"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Empleados</Link></Button></div>
            
            {employee?.isDeleted && (
                <Alert variant="destructive" className="border-2 animate-pulse bg-destructive/10">
                    <UserX className="h-5 w-5" />
                    <AlertTitle className="font-bold text-lg">EMPLEADO DADO DE BAJA</AlertTitle>
                    <AlertDescription className="font-medium">
                        Esta persona fue despedida o dada de baja el día {employee.dismissedAt ? new Date(employee.dismissedAt).toLocaleDateString('es-HN', { dateStyle: 'full' }) : 'No especificada'}. Sus accesos al sistema han sido revocados permanentemente.
                    </AlertDescription>
                </Alert>
            )}

            <div className="grid gap-6 md:grid-cols-3">
                <div className="md:col-span-2 space-y-6">
                    <Card>
                        <CardHeader className="border-b">
                            {isLoading ? (<div className='flex items-center gap-4'><Skeleton className="h-24 w-24 rounded-full" /><div className='space-y-2'><Skeleton className="h-8 w-48" /><Skeleton className="h-5 w-64" /></div></div>) 
                            : (employee || (user && user.uid === employeeId)) ? (<div className='flex flex-col sm:flex-row items-start sm:items-center gap-6'>
                                <Avatar className="h-24 w-24 border">
                                    <AvatarImage src={employee?.profilePictureUrl || ''} alt={employee?.firstName || user?.email || ''} />
                                    <AvatarFallback className="text-4xl">{employee?.firstName?.charAt(0) || user?.email?.charAt(0)}{employee?.lastName?.charAt(0) || ""}</AvatarFallback>
                                </Avatar>
                                <div className="flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <CardTitle className="text-3xl font-headline">{employee?.firstName ? `${employee.firstName} ${employee.lastName}` : "Perfil Incompleto"}</CardTitle>
                                        {customerStatus?.isCustomer && <Badge variant="outline" className="gap-1 border-primary bg-primary/5"><Users className="h-3 w-3" /> Perfil Cliente Activo</Badge>}
                                        {employee?.isDeleted && <Badge variant="destructive" className="gap-1 uppercase tracking-widest px-3"><UserX className="h-3 w-3" /> Inactivo / Despedido</Badge>}
                                    </div>
                                    <div className="mt-2 flex flex-col gap-2 text-muted-foreground">
                                        <div className="flex items-center gap-2"><Briefcase className="h-4 w-4"/> {employee?.role || (isOwner ? 'Owner' : 'Seller')}</div>
                                        <div className="flex items-center gap-2"><Building className="h-4 w-4"/> {branchName}</div>
                                        <div className="flex items-center gap-2"><IdCard className="h-4 w-4 text-primary"/> <span className="font-semibold text-foreground">{employee?.identityNumber || 'No especificada'}</span></div>
                                        <div className="flex items-center gap-2"><Mail className="h-4 w-4"/> {employee?.email || user?.email}</div>
                                        <div className="flex items-center gap-2"><Phone className="h-4 w-4"/> {employee?.phoneNumber || 'No especificado'}</div>
                                    </div>
                                </div>
                            </div>) : <CardTitle>Empleado no encontrado</CardTitle>}
                        </CardHeader>
                        <Form {...form}>
                            <form onSubmit={form.handleSubmit(onSubmit)}>
                                <CardContent className="pt-6">
                                    {isLoading ? <Skeleton className='h-64 w-full'/> : (employee || (user && user.uid === employeeId)) ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
                                            <h3 className="text-lg font-medium col-span-full">Detalles del Personal</h3>
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="firstName" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Nombre</FormLabel>
                                                        <FormControl><Input {...field} disabled={!canEdit} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="lastName" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Apellido</FormLabel>
                                                        <FormControl><Input {...field} disabled={!canEdit} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />

                                            <FormItem>
                                                <FormLabel>Nº de Identidad</FormLabel>
                                                <FormControl><Input value={employee?.identityNumber || ''} disabled className="bg-muted" /></FormControl>
                                                <p className="text-[10px] text-muted-foreground">Este dato se sincroniza con el perfil de cliente.</p>
                                            </FormItem>
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="phoneNumber" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Teléfono</FormLabel>
                                                        <FormControl><Input {...field} disabled={!canEdit} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="profilePictureUrl" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>URL de Foto de Perfil</FormLabel>
                                                        <FormControl><Input {...field} placeholder="https://example.com/image.png" disabled={!canEdit} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="role" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Rol</FormLabel>
                                                        <Select onValueChange={field.onChange} value={field.value} disabled={!canManageSensitive}>
                                                            <FormControl>
                                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                <SelectItem value="Seller">Vendedor</SelectItem>
                                                                <SelectItem value="Manager">Gerente</SelectItem>
                                                                <SelectItem value="Owner">Propietario</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="assignedBranchId" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Sucursal</FormLabel>
                                                        <Select onValueChange={field.onChange} value={field.value} disabled={!canManageSensitive || isBranchLoading}>
                                                            <FormControl>
                                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                {branches.map(branch => (
                                                                    <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="salary" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Salario Mensual (L)</FormLabel>
                                                        <FormControl><Input type="number" step="0.01" {...field} disabled={!canManageSensitive} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />
                                            
                                            <FormField 
                                                control={form.control} 
                                                name="paymentDayOfMonth" 
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <FormLabel>Día de Pago (1-31)</FormLabel>
                                                        <FormControl><Input type="number" min="1" max="31" {...field} disabled={!canManageSensitive} /></FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )} 
                                            />
                                        </div>
                                    ) : <p>No se pudo cargar la información del empleado.</p>}
                                </CardContent>
                                {canEdit && (employee || (user && user.uid === employeeId)) && (
                                    <CardFooter className='border-t pt-6'>
                                        <Button type="submit" disabled={form.formState.isSubmitting}>
                                            {form.formState.isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin"/> Guardando...</> : 'Guardar Cambios'}
                                        </Button>
                                    </CardFooter>
                                )}
                            </form>
                        </Form>
                    </Card>

                    {customerStatus?.isCustomer && (
                         <Card className={`border-2 ${customerStatus.isDelinquent ? 'border-destructive bg-destructive/5' : 'border-primary/20 bg-primary/5'}`}>
                            <CardHeader>
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <ShieldAlert className={`h-6 w-6 ${customerStatus.isDelinquent ? 'text-destructive' : 'text-primary'}`} />
                                        <div>
                                            <CardTitle className="text-xl">Historial de Riesgo (Como Cliente)</CardTitle>
                                            <CardDescription>Sincronización automática de deudas y comportamiento comercial.</CardDescription>
                                        </div>
                                    </div>
                                    <Button asChild variant="outline" size="sm" className="gap-2">
                                        <Link href={`/dashboard/customers/${customerStatus.customerProfileId}`}>
                                            Ver Perfil Cliente <ShoppingBag className="h-4 w-4" />
                                        </Link>
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="grid md:grid-cols-2 gap-6">
                                <div className="p-4 bg-background rounded-lg border shadow-sm flex flex-col justify-center text-center">
                                    <p className="text-xs text-muted-foreground uppercase font-bold tracking-widest mb-1">Deuda Pendiente en Tienda</p>
                                    <p className={`text-4xl font-bold ${customerStatus.totalDebt > 0 ? 'text-destructive' : 'text-green-600'}`}>{formatCurrency(customerStatus.totalDebt)}</p>
                                </div>
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3">
                                        {customerStatus.isDelinquent ? (
                                            <Badge variant="destructive" className="h-10 px-4 text-sm animate-pulse gap-2">
                                                <AlertTriangle className="h-4 w-4" /> EMPLEADO EN MORA
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline" className="h-10 px-4 text-sm bg-green-50 text-green-700 border-green-200 gap-2">
                                                <ShieldAlert className="h-4 w-4" /> CUENTA AL DÍA
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed italic">
                                        * Esta información se actualiza automáticamente cuando el empleado realiza compras al crédito en cualquiera de nuestras sucursales.
                                    </p>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </div>
                <div className="md:col-span-1 space-y-6">
                    {(employee || (user && user.uid === employeeId)) && (
                      <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Resumen de Pago</CardTitle>
                            <CardDescription>Estado actual del salario y adelantos.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                           {isLoading ? <Skeleton className="h-40"/> : (
                            <>
                                <div className="space-y-2">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Adelantos</span>
                                        <span className="font-medium text-red-500">{formatCurrency(totalAdvances)}</span>
                                    </div>
                                    <Progress value={advancePercentage} aria-label={`${advancePercentage.toFixed(0)}% del salario retirado`} />
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Salario Base</span>
                                        <span className="font-medium">{formatCurrency(salary)}</span>
                                    </div>
                                </div>
                                <div className="p-3 bg-muted/50 rounded-md text-center">
                                    <p className="text-sm text-muted-foreground">Salario Restante a Pagar</p>
                                    <p className="text-2xl font-bold text-primary">{formatCurrency(salary - totalAdvances)}</p>
                                </div>
                                 <Table>
                                    <TableHeader><TableRow><TableHead>Adelantos Pendientes</TableHead><TableHead className="text-right">Monto</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {outstandingAdvances.length > 0 ? outstandingAdvances.map(adv => (
                                            <TableRow key={adv.id}>
                                                <TableCell className="text-xs">
                                                    <div>{formatDate(adv.recordDate)}</div>
                                                    <div className="text-muted-foreground text-[10px]">{adv.description}</div>
                                                </TableCell>
                                                <TableCell className="text-right text-xs font-medium">{formatCurrency(adv.amount)}</TableCell>
                                            </TableRow>
                                        )) : <TableRow><TableCell colSpan={2} className="h-20 text-center text-muted-foreground text-xs">Sin adelantos pendientes.</TableCell></TableRow>}
                                    </TableBody>
                                </Table>
                            </>
                           )}
                        </CardContent>
                        {isMounted && employee && !employee.isDeleted && (
                            <CardFooter className="grid grid-cols-2 gap-2">
                                {(canManageSensitive || (user && user.uid === employee.id)) && (
                                     <AddAdvanceDialog employee={employee} onSuccess={onActionSuccess} />
                                )}
                                {canManageSensitive && (
                                    <AddPaymentDialog employee={employee} advances={outstandingAdvances} onSuccess={onActionSuccess} />
                                )}
                            </CardFooter>
                        )}
                      </Card>
                    )}
                    {employee && <EmployeeNotes employee={employee} onNoteAdded={refetchEmployee} />}
                </div>
            </div>
            <Card>
                <CardHeader><CardTitle>Historial de Pagos de Salario</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow><TableHead>Fecha de Pago</TableHead><TableHead>Salario Base</TableHead><TableHead>Adelantos</TableHead><TableHead className="text-right">Monto Pagado</TableHead><TableHead>Recibo</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {isLoadingPayments && Array.from({ length: 2 }).map((_, i) => <TableRow key={i}><TableCell colSpan={5}><Skeleton className='h-8 w-full' /></TableCell></TableRow>)}
                            {!isLoadingPayments && paymentRecords && paymentRecords.length > 0 ? (
                                paymentRecords.map(payment => (
                                    <TableRow key={payment.id}>
                                        <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                                        <TableCell>{formatCurrency(payment.baseSalary)}</TableCell>
                                        <TableCell className="text-red-500">{formatCurrency(payment.advancesDeducted)}</TableCell>
                                        <TableCell className="text-right font-medium">{formatCurrency(payment.amount)}</TableCell>
                                        <TableCell>
                                            <Button 
                                                variant="outline" 
                                                size="sm" 
                                                onClick={() => handleViewReceipt(payment)}
                                                disabled={generatingReceiptId === payment.id}
                                            >
                                                {generatingReceiptId === payment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                                                Ver
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : null}
                            {!isLoadingPayments && (!paymentRecords || paymentRecords.length === 0) && (<TableRow><TableCell colSpan={5} className="text-center text-muted-foreground p-4">No hay pagos registrados.</TableCell></TableRow>)}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
