'use client';

import { useMemo, useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup, query, where, doc, updateDoc } from 'firebase/firestore';
import type { CreditRecord, CustomerProfile, DebtPayment } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { MessageSquare, Mail, Phone, Loader2, History, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { differenceInDays, startOfDay } from 'date-fns';

type DebtReminderOutput = {
    whatsappMessage: string;
    smsMessage: string;
    emailSubject: string;
    emailBody: string;
};

type debtorNotification = {
    credit: CreditRecord;
    customer: CustomerProfile;
    messages?: DebtReminderOutput;
    status: 'pending' | 'generating' | 'ready' | 'sent';
    isRecentlyNotified: boolean;
};

export function DebtReminders() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [notifications, setNotifications] = useState<debtorNotification[]>([]);
    const [isScanning, setIsScanning] = useState(false);

    // Fetch all unpaid credits from all customers
    const creditsQuery = useMemoFirebase(() => (firestore ? collectionGroup(firestore, 'credit_records') : null), [firestore]);
    const { data: allCredits, isLoading: loadingCredits } = useCollection<CreditRecord>(creditsQuery);

    const customersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'customer_profiles') : null), [firestore]);
    const { data: allCustomers, isLoading: loadingCustomers } = useCollection<CustomerProfile>(customersQuery);

    const handleScan = async () => {
        if (!allCredits || !allCustomers) return;

        setIsScanning(true);
        const now = new Date();
        const today = startOfDay(now);
        
        const overdue = allCredits.filter(credit => {
            if (credit.isPaid || !credit.dueDate) return false;
            const dueDate = startOfDay(new Date(credit.dueDate));
            return dueDate <= today;
        });

        const newNotifications: debtorNotification[] = overdue.map(credit => {
            const customer = allCustomers.find(c => c.id === credit.customerProfileId);
            let recentlyNotified = false;
            if (credit.lastReminderSentAt) {
                const lastSent = new Date(credit.lastReminderSentAt);
                recentlyNotified = differenceInDays(now, lastSent) < 8;
            }

            return {
                credit,
                customer: customer!,
                status: 'pending',
                isRecentlyNotified: recentlyNotified
            };
        }).filter(n => !!n.customer);

        newNotifications.sort((a, b) => b.credit.amount - a.credit.amount);
        setNotifications(newNotifications);
        setIsScanning(false);
        
        if (newNotifications.length === 0) {
            toast({ title: "Todo al día", description: "No se encontraron créditos vencidos que requieran recordatorio hoy." });
        }
    };

    const handleGenerateMessages = async (index: number) => {
        setNotifications(prev => prev.map((n, i) => i === index ? { ...n, status: 'generating' } : n));

        // Simular un pequeño retardo para feedback visual
        await new Promise(resolve => setTimeout(resolve, 600));

        try {
            const notif = notifications[index];
            const startFormatted = new Date(notif.credit.creditDate).toLocaleDateString('es-HN');
            const dueFormatted = new Date(notif.credit.dueDate).toLocaleDateString('es-HN');
            const customerName = notif.customer.fullName;
            const customerID = notif.customer.identityNumber;
            const amountDue = notif.credit.amount;
            
            // Concept logic: prioritizes note if it's a loan
            const isManualLoan = notif.credit.saleId.startsWith('LOAN-');
            const concept = isManualLoan 
                ? (notif.credit.description || "Préstamo Manual") 
                : (notif.credit.description || `Venta #${notif.credit.saleId.substring(0,8)}`);

            const businessName = "Pulpería Yorleny"; // Cambiar según el nombre de tu negocio
            const formattedAmount = `L ${amountDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

            const systemNoteText = "\n\nNota: Este es un mensaje generado automáticamente por nuestro sistema a partir de la información registrada en nuestra base de datos, sin intervención humana.\n\nSi desea más información, puede responder a este mensaje y esperar unos momentos. Con gusto será atendido a la brevedad.\n\nAgradecemos de antemano su comprensión.";
            const whatsappSystemNoteText = "\n\n_Nota: Este es un mensaje generado automáticamente por nuestro sistema a partir de la información registrada en nuestra base de datos, sin intervención humana._\n\n_Si desea más información, puede responder a este mensaje y esperar unos momentos. Con gusto será atendido a la brevedad._\n\n_Agradecemos de antemano su comprensión._";

            const whatsappMessage = `Estimado/a *${customerName}* (ID: ${customerID}), le saludamos cordialmente de *${businessName}*.\n\nLe recordamos de manera atenta que su crédito por un monto de *${formattedAmount}*, otorgado el día ${startFormatted} bajo el concepto de "${concept}", se encuentra vencido desde el pasado ${dueFormatted}.\n\nLe solicitamos amable y respetuosamente que pase por nuestra sucursal a la brevedad posible para cancelar su saldo pendiente o realizar un abono. Su cumplimiento es muy importante para nosotros.\n\n¡Le deseamos un excelente día!${whatsappSystemNoteText}`;

            const smsMessage = `${businessName}: Estimado/a ${customerName}, le recordamos su saldo pendiente de ${formattedAmount} (ID: ${customerID}) vencido el ${dueFormatted}. Favor pasar a cancelar. Gracias.`;

            const emailSubject = `Recordatorio de Saldo Pendiente - ${businessName}`;
            const emailBody = `Estimado/a ${customerName},\n\nEspero que este mensaje le encuentre bien.\n\nPor parte de ${businessName}, le contactamos para recordarle cordialmente que su cuenta (Identidad: ${customerID}) presenta un saldo pendiente de ${formattedAmount}.\n\nDetalles del Crédito:\n- Concepto: ${concept}\n- Fecha de otorgamiento: ${startFormatted}\n- Fecha de vencimiento: ${dueFormatted}\n\nLe solicitamos respetuosamente presentarse en nuestra sucursal para regularizar su situación. Si usted ya realizó el pago, por favor ignore este mensaje.\n\nAgradecemos su atención y su preferencia.\n\nAtentamente,\nDepartamento de Cobranza\n${businessName}${systemNoteText}`;

            const messages: DebtReminderOutput = {
                whatsappMessage,
                smsMessage,
                emailSubject,
                emailBody
            };

            setNotifications(prev => prev.map((n, i) => i === index ? { ...n, messages, status: 'ready' } : n));
        } catch (error) {
            setNotifications(prev => prev.map((n, i) => i === index ? { ...n, status: 'pending' } : n));
            toast({ variant: 'destructive', title: "Error", description: "No se pudieron preparar los datos." });
        }
    };

    const markAsSent = async (index: number) => {
        if (!firestore) return;
        const notif = notifications[index];
        
        try {
            const creditRef = doc(firestore, `customer_profiles/${notif.customer.id}/credit_records`, notif.credit.id);
            const now = new Date().toISOString();
            await updateDoc(creditRef, { lastReminderSentAt: now });

            setNotifications(prev => prev.map((n, i) => i === index ? { 
                ...n, 
                status: 'sent', 
                credit: { ...n.credit, lastReminderSentAt: now } 
            } : n));
            
            toast({ title: "Recordatorio Registrado" });
        } catch (error) {
            console.error(error);
        }
    };

    const handleSendWhatsApp = (index: number) => {
        const notif = notifications[index];
        if (!notif.messages || !notif.customer.phoneNumber) return;
        const phone = notif.customer.phoneNumber.replace(/\D/g, '');
        const text = encodeURIComponent(notif.messages.whatsappMessage);
        window.open(`https://wa.me/${phone}?text=${text}`, '_blank');
        markAsSent(index);
    };

    const handleSendEmail = (index: number) => {
        const notif = notifications[index];
        if (!notif.messages || !notif.customer.email) return;
        const subject = encodeURIComponent(notif.messages.emailSubject);
        const body = encodeURIComponent(notif.messages.emailBody);
        window.open(`mailto:${notif.customer.email}?subject=${subject}&body=${body}`, '_blank');
        markAsSent(index);
    };

    const isLoading = loadingCredits || loadingCustomers;

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-col md:flex-row items-center justify-between gap-4">
                    <div>
                        <CardTitle className="font-headline text-2xl flex items-center gap-2">
                            <Clock className="h-6 w-6 text-primary" />
                            Cobranza Profesional Estructurada
                        </CardTitle>
                        <CardDescription>
                            Detecta créditos vencidos y genera automáticamente mensajes cordiales con datos dinámicos.
                        </CardDescription>
                    </div>
                    <Button onClick={handleScan} disabled={isScanning || isLoading} className="gap-2 shadow-lg h-12 px-6">
                        {isScanning ? <Loader2 className="h-5 w-5 animate-spin" /> : <History className="h-5 w-5" />}
                        ESCANEAR DEUDORES
                    </Button>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Monto Pendiente</TableHead>
                                <TableHead>Vencimiento</TableHead>
                                <TableHead>Último Aviso</TableHead>
                                <TableHead className="text-right">Acción</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 3 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-12 w-full" /></TableCell></TableRow>
                                ))
                            ) : notifications.length > 0 ? (
                                notifications.map((notif, idx) => (
                                    <TableRow key={notif.credit.id} className={notif.status === 'sent' ? 'bg-green-50/30' : ''}>
                                        <TableCell>
                                            <div className="font-bold">{notif.customer.fullName}</div>
                                            <div className="text-[10px] text-muted-foreground flex items-center gap-1 uppercase">
                                                <Phone className="h-2.5 w-2.5" /> {notif.customer.phoneNumber || 'Sin teléfono'}
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="font-bold text-destructive">L {notif.credit.amount.toFixed(2)}</div>
                                            {notif.isRecentlyNotified && (
                                                <Badge variant="outline" className="text-[8px] h-4 bg-amber-50 text-amber-700 border-amber-200">Aviso Reciente</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <div className="text-sm">{new Date(notif.credit.dueDate).toLocaleDateString('es-HN')}</div>
                                            <div className="text-[9px] text-destructive font-bold uppercase">Atrasado</div>
                                        </TableCell>
                                        <TableCell>
                                            {notif.credit.lastReminderSentAt 
                                                ? <div className="text-sm font-medium text-primary">{new Date(notif.credit.lastReminderSentAt).toLocaleDateString('es-HN')}</div>
                                                : <Badge variant="secondary" className="text-[9px]">Nunca avisado</Badge>
                                            }
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {notif.status === 'pending' && (
                                                <Button size="sm" variant="outline" onClick={() => handleGenerateMessages(idx)} className="border-primary/40 hover:bg-primary/5">
                                                    Generar Mensaje
                                                </Button>
                                            )}
                                            {notif.status === 'generating' && (
                                                <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground italic">
                                                    <Loader2 className="h-3 w-3 animate-spin" /> Preparando datos...
                                                </div>
                                            )}
                                            {notif.status === 'ready' && (
                                                <div className="flex justify-end gap-2">
                                                    <Button size="icon" variant="outline" className="h-9 w-9 text-green-600 border-green-200 hover:bg-green-50" onClick={() => handleSendWhatsApp(idx)} title="Enviar WhatsApp">
                                                        <MessageSquare className="h-5 w-5" />
                                                    </Button>
                                                    <Button size="icon" variant="outline" className="h-9 w-9 text-blue-600 border-blue-200 hover:bg-blue-50" onClick={() => handleSendEmail(idx)} title="Enviar Correo" disabled={!notif.customer.email}>
                                                        <Mail className="h-5 w-5" />
                                                    </Button>
                                                    <Button size="icon" variant="outline" className="h-9 w-9" onClick={() => {
                                                        const text = notif.messages?.smsMessage;
                                                        navigator.clipboard.writeText(text || '');
                                                        toast({ title: "SMS copiado", description: "El mensaje está en tu portapapeles." });
                                                        markAsSent(idx);
                                                    }} title="Copiar SMS">
                                                        <Phone className="h-5 w-5" />
                                                    </Button>
                                                </div>
                                            )}
                                            {notif.status === 'sent' && (
                                                <div className="flex flex-col items-end">
                                                    <Badge className="bg-green-600 text-white gap-1">
                                                        <CheckCircle2 className="h-3 w-3" /> Enviado
                                                    </Badge>
                                                    <Button variant="link" size="sm" className="h-auto p-0 mt-1 text-[10px]" onClick={() => {
                                                        setNotifications(prev => prev.map((n, i) => i === idx ? { ...n, status: 'pending' } : n));
                                                    }}>Volver a generar</Button>
                                                </div>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={5} className="h-48 text-center text-muted-foreground border-2 border-dashed rounded-lg">
                                        <div className="flex flex-col items-center gap-3">
                                            <AlertTriangle className="h-10 w-10 text-muted-foreground/30" />
                                            <p className="max-w-[250px] mx-auto">Haga clic en el botón superior para buscar clientes con deudas fuera de fecha.</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
