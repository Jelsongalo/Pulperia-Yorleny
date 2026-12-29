'use client';

import { useForm, type SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { collection, collectionGroup, getDocs, query, where } from 'firebase/firestore';
import type { ProductItem, CreditRecord, CashFlowRecord, CustomerProfile, SaleRecord, GeneralNote } from '@/lib/types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { subDays, startOfDay } from 'date-fns';

declare module 'jspdf' {
  interface jsPDF {
    autoTable: (options: any) => jsPDF;
  }
}

const formSchema = z.object({
  dateRange: z.string().min(1, 'Debe seleccionar un rango de fechas.'),
});

export function GenerateReportForm() {
  const { toast } = useToast();
  const [isGenerating, setIsGenerating] = useState(false);
  const firestore = useFirestore();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      dateRange: 'last-week',
    },
  });

  const onSubmit: SubmitHandler<z.infer<typeof formSchema>> = async (data) => {
    setIsGenerating(true);
    if (!firestore) {
      toast({
        variant: 'destructive',
        title: 'Error de base de datos',
        description: 'No se pudo conectar a la base de datos. Intente de nuevo.',
      });
      setIsGenerating(false);
      return;
    }

    try {
        const now = new Date();
        let startDate: Date;
        switch(data.dateRange) {
            case 'today':
                startDate = startOfDay(now);
                break;
            case 'last-week':
                startDate = startOfDay(subDays(now, 7));
                break;
            case 'last-month':
                startDate = startOfDay(subDays(now, 30));
                break;
            case 'last-year':
                 startDate = startOfDay(subDays(now, 365));
                 break;
            default:
                startDate = new Date(0); // Epoch
        }
        
        const dateRangeLabel = {
            'today': 'Hoy',
            'last-week': 'Última Semana',
            'last-month': 'Último Mes',
            'last-year': 'Último Año',
          }[data.dateRange] || 'Desde el inicio';


        // --- FETCH ALL DATA ---
        const productsSnap = await getDocs(collection(firestore, 'product_items'));
        const productsData = productsSnap.docs.map(doc => doc.data() as ProductItem);
        
        const salesQuery = query(collection(firestore, 'sale_records'), where('saleDate', '>=', startDate.toISOString()));
        const salesSnap = await getDocs(salesQuery);
        const salesData = salesSnap.docs.map(doc => doc.data() as SaleRecord);

        const allCreditsSnap = await getDocs(collectionGroup(firestore, 'credit_records'));
        const allCreditsData = allCreditsSnap.docs.map(doc => doc.data() as CreditRecord);
        const creditsData = allCreditsData.filter(cr => {
            if (!cr.creditDate || typeof cr.creditDate !== 'string') return false;
            const creditDate = new Date(cr.creditDate);
            return !isNaN(creditDate.getTime()) && creditDate >= startDate;
        });

        const cashFlowSnap = await getDocs(query(collection(firestore, 'cash_flow_records'), where('recordDate', '>=', startDate.toISOString())));
        const cashFlowData = cashFlowSnap.docs.map(doc => doc.data() as CashFlowRecord);
        
        const customersSnap = await getDocs(collection(firestore, 'customer_profiles'));
        const customerMap = new Map(customersSnap.docs.map(doc => [doc.id, doc.data() as CustomerProfile]));
        
        const notesSnap = await getDocs(query(collection(firestore, 'general_notes'), where('date', '>=', startDate.toISOString())));
        const notesData = notesSnap.docs.map(doc => doc.data() as GeneralNote);


        // --- PROCESS DATA ---
        const soldItemsMap = new Map<string, number>();
        salesData.forEach(sale => {
            sale.items.forEach(item => {
                soldItemsMap.set(item.productItemId, (soldItemsMap.get(item.productItemId) || 0) + item.quantity);
            });
        });

        const totalInventoryValue = productsData.reduce((sum, p) => sum + (p.price * p.stockQuantity), 0);
        const totalIncome = cashFlowData.filter(cf => cf.type === 'Income').reduce((sum, cf) => sum + cf.amount, 0);
        const totalExpense = cashFlowData.filter(cf => cf.type === 'Expense').reduce((sum, cf) => sum + cf.amount, 0);
        const cashBalance = totalIncome - totalExpense;
        const totalCreditPending = creditsData.filter(cr => !cr.isPaid).reduce((sum, cr) => sum + cr.amount, 0);

        const stockWithdrawals = cashFlowData.filter(cf => cf.description.startsWith('Retiro de stock:'));
        const otherMovements = cashFlowData.filter(cf => 
            cf.type === 'Expense' &&
            !cf.description.startsWith('Pago de salario') &&
            !cf.description.startsWith('Devolución de venta') &&
            !cf.description.startsWith('Anulación de venta') &&
            !cf.description.startsWith('Retiro de stock:')
        );

      // --- CREATE PDF ---
      const doc = new jsPDF();
      const pageHeight = doc.internal.pageSize.height;
      let y = 20;

      const checkY = (needed: number) => {
        if (y + needed > pageHeight - 15) {
            doc.addPage();
            y = 15;
        }
      };

      // Header
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text("Reporte de Gestión - Galo's Corp S.A.", 14, y);
      y += 10;
      
      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      doc.text(`Periodo del Reporte: ${dateRangeLabel}`, 14, y);
      y += 6;
      doc.text(`Fecha de Generación: ${new Date().toLocaleDateString('es-HN')}`, 14, y);
      y += 12;
      
      // Summary Section
      checkY(40);
      doc.setFontSize(14).setFont('helvetica', 'bold').text("Resumen General del Periodo", 14, y);
      y += 8;
      doc.setFontSize(11).setFont('helvetica', 'normal');
      doc.text(`Dinero en Caja (Saldo del Periodo):`, 14, y);
      doc.text(`L ${cashBalance.toFixed(2)}`, 100, y, { align: 'left'});
      y += 7;
      doc.text(`Total Egresos (Gastos):`, 14, y);
      doc.text(`L ${totalExpense.toFixed(2)}`, 100, y, { align: 'left'});
      y += 7;
      doc.text(`Valor Total del Inventario (Actual):`, 14, y);
      doc.text(`L ${totalInventoryValue.toFixed(2)}`, 100, y, { align: 'left'});
      y += 7;
      doc.text(`Créditos Pendientes de Pago (Total):`, 14, y);
      doc.text(`L ${totalCreditPending.toFixed(2)}`, 100, y, { align: 'left'});
      y += 12;

      // 1. Inventory and Sales Details
      checkY(20);
      doc.setFontSize(14).setFont('helvetica', 'bold').text("Detalle de Inventario y Ventas del Periodo", 14, y);
      y += 5;
      autoTable(doc, {
        startY: y,
        head: [['Artículo', 'Vendidos', 'Stock Actual', 'Precio Unit.', 'Valor del Stock']],
        body: productsData.map(p => [
            p.name,
            soldItemsMap.get(p.id)?.toString() || '0',
            p.stockQuantity.toString(),
            `L ${p.price.toFixed(2)}`,
            `L ${(p.price * p.stockQuantity).toFixed(2)}`
        ]),
        didDrawPage: (data) => { y = data.cursor?.y || 15; }
      });
      y += 5;

      // 2. Cash Flow Details
      checkY(20);
      doc.setFontSize(14).setFont('helvetica', 'bold').text(`Flujo de Caja (${dateRangeLabel})`, 14, y);
      y += 5;
      autoTable(doc, {
        startY: y,
        head: [['Fecha', 'Descripción', 'Tipo', 'Monto']],
        body: cashFlowData.map(cf => [
            new Date(cf.recordDate).toLocaleDateString('es-HN'),
            cf.description,
            cf.type === 'Income' ? 'Ingreso' : 'Egreso',
            `L ${cf.amount.toFixed(2)}`
        ]),
        didDrawPage: (data) => { y = data.cursor?.y || 15; }
      });
       y += 5;

      // 3. Credits Details
      checkY(20);
      doc.setFontSize(14).setFont('helvetica', 'bold').text(`Créditos Otorgados (${dateRangeLabel})`, 14, y);
      y += 5;
      autoTable(doc, {
        startY: y,
        head: [['Cliente', 'Fecha Crédito', 'Fecha Venc.', 'Monto', 'Estado']],
        body: creditsData.map(cr => [
            customerMap.get(cr.customerProfileId)?.fullName || 'N/A',
            new Date(cr.creditDate).toLocaleDateString('es-HN'),
            new Date(cr.dueDate).toLocaleDateString('es-HN'),
            `L ${cr.amount.toFixed(2)}`,
            cr.isPaid ? 'Pagado' : 'Pendiente'
        ]),
        didDrawPage: (data) => { y = data.cursor?.y || 15; }
      });
      y += 5;

      // 4. Stock Withdrawals
      if (stockWithdrawals.length > 0) {
        checkY(20);
        doc.setFontSize(14).setFont('helvetica', 'bold').text(`Retiros de Inventario del Periodo`, 14, y);
        y += 5;
        autoTable(doc, {
            startY: y,
            head: [['Fecha', 'Descripción', 'Registrado por', 'Valor del Gasto']],
            body: stockWithdrawals.map(cf => [
                new Date(cf.recordDate).toLocaleDateString('es-HN'),
                cf.description,
                cf.createdByName,
                `L ${cf.amount.toFixed(2)}`
            ]),
            didDrawPage: (data) => { y = data.cursor?.y || 15; }
        });
        y += 5;
      }

      // 5. Other Movements
      if (otherMovements.length > 0) {
          checkY(20);
          doc.setFontSize(14).setFont('helvetica', 'bold').text(`Otros Movimientos de Caja`, 14, y);
          y += 5;
          autoTable(doc, {
              startY: y,
              head: [['Fecha', 'Descripción', 'Tipo', 'Registrado por', 'Monto']],
              body: otherMovements.map(cf => [
                  new Date(cf.recordDate).toLocaleDateString('es-HN'),
                  cf.description,
                  cf.type === 'Income' ? 'Ingreso' : 'Egreso',
                  cf.createdByName,
                  `L ${cf.amount.toFixed(2)}`
              ]),
              didDrawPage: (data) => { y = data.cursor?.y || 15; }
          });
          y += 5;
      }
      
      // 6. General Notes
      if(notesData.length > 0) {
          checkY(20);
          doc.setFontSize(14).setFont('helvetica', 'bold').text(`Notas Generales del Periodo`, 14, y);
          y += 5;
          autoTable(doc, {
              startY: y,
              head: [['Fecha', 'Autor', 'Nota']],
              body: notesData.map(note => [
                  new Date(note.date).toLocaleDateString('es-HN'),
                  note.authorName,
                  note.text
              ]),
              didDrawPage: (data) => { y = data.cursor?.y || 15; },
              columnStyles: { 2: { cellWidth: 'auto' } }
          });
          y += 5;
      }
      
      // Save the PDF
      doc.save(`reporte_galos-corp_${new Date().toISOString().split('T')[0]}.pdf`);

      toast({
        title: 'Reporte Generado',
        description: 'El reporte en PDF se ha descargado exitosamente.',
      });
    } catch (error) {
      console.error('Error generating report:', error);
      toast({
        variant: 'destructive',
        title: 'Error al generar reporte',
        description: 'Hubo un problema al crear el PDF. Intente de nuevo.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <FormField
          control={form.control}
          name="dateRange"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Seleccione el Rango de Fechas para el Reporte</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccione un rango" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="today">Hoy</SelectItem>
                  <SelectItem value="last-week">Última semana</SelectItem>
                  <SelectItem value="last-month">Último mes</SelectItem>
                  <SelectItem value="last-year">Último año</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="w-full font-headline tracking-wider" disabled={isGenerating}>
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Generando Reporte...
            </>
          ) : (
            'Generar PDF'
          )}
        </Button>
      </form>
    </Form>
  );
}
