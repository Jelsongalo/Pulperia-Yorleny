'use client';

import { useMemo, useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { SaleRecord, UserProfile } from '@/lib/types';
import { useBranch, useCurrentDashboardUser } from '../../layout';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Users, BarChart3, CalendarDays, TrendingUp } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isSameDay, isSameWeek, isSameMonth, parseISO, format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';

type EmployeeSalesData = {
  sellerId: string;
  sellerName: string;
  totalAmount: number;
  salesCount: number;
  averageSale: number;
};

type ViewType = 'day' | 'week' | 'month' | 'all';

export function EmployeeSalesReport() {
  const firestore = useFirestore();
  const { activeBranchId, isBranchLoading } = useBranch();
  const { isOwner, isManager, isLoading: isUserLoading } = useCurrentDashboardUser();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [viewType, setViewType] = useState<ViewType>('month');

  const salesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collection(firestore, 'sale_records');
    if (activeBranchId) return query(collection(firestore, 'sale_records'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);

  const { data: allSales, isLoading: isLoadingSales } = useCollection<SaleRecord>(salesQuery);

  const isLoading = isLoadingSales || isBranchLoading || isUserLoading;

  const reportData = useMemo(() => {
    if (!allSales) return [];

    const dataMap = new Map<string, EmployeeSalesData>();

    const isInRange = (date: Date) => {
      if (viewType === 'all') return true;
      if (viewType === 'day') return isSameDay(date, selectedDate);
      if (viewType === 'week') return isSameWeek(date, selectedDate, { weekStartsOn: 1 });
      if (viewType === 'month') return isSameMonth(date, selectedDate);
      return false;
    };

    allSales.forEach(sale => {
      if (sale.status === 'annulled') return;
      if (isOwner && activeBranchId && sale.branchId !== activeBranchId && !(activeBranchId === 'main' && !sale.branchId)) return;

      const saleDate = parseISO(sale.saleDate);
      if (isInRange(saleDate)) {
        const sellerId = sale.sellerId;
        const existing = dataMap.get(sellerId);
        if (existing) {
          existing.totalAmount += sale.total;
          existing.salesCount += 1;
          existing.averageSale = existing.totalAmount / existing.salesCount;
        } else {
          dataMap.set(sellerId, {
            sellerId,
            sellerName: sale.sellerName || 'Vendedor Desconocido',
            totalAmount: sale.total,
            salesCount: 1,
            averageSale: sale.total,
          });
        }
      }
    });

    return Array.from(dataMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [allSales, viewType, selectedDate, isOwner, activeBranchId]);

  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const COLORS = ['#d4af37', '#b08d2c', '#8e6d1e', '#6d5012', '#4b3509'];

  if (!isOwner && !isManager) {
    return <div className="p-10 text-center">Acceso restringido.</div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="font-headline text-2xl flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" />
              Desempeño de Ventas por Personal
            </CardTitle>
            <CardDescription>
              Resumen de cuánto ha vendido cada empleado en el periodo seleccionado.
            </CardDescription>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
            <Tabs value={viewType} onValueChange={(v) => setViewType(v as ViewType)} className="w-full sm:w-auto">
              <TabsList className="grid w-full grid-cols-4 sm:w-[300px]">
                <TabsTrigger value="day">Día</TabsTrigger>
                <TabsTrigger value="week">Semana</TabsTrigger>
                <TabsTrigger value="month">Mes</TabsTrigger>
                <TabsTrigger value="all">Todo</TabsTrigger>
              </TabsList>
            </Tabs>

            {viewType !== 'all' && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-full sm:w-[200px] justify-start text-left font-normal">
                    <CalendarDays className="mr-2 h-4 w-4" />
                    {selectedDate ? format(selectedDate, "PPP", { locale: es }) : <span>Seleccionar</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(d) => d && setSelectedDate(d)}
                    initialFocus
                    locale={es}
                  />
                </PopoverContent>
              </Popover>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-[300px] w-full" />
          ) : reportData.length > 0 ? (
            <div className="space-y-8">
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={reportData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="sellerName" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12 }} tickFormatter={(value) => `L${value}`} />
                    <Tooltip 
                      formatter={(value: number) => [formatCurrency(value), 'Total Vendido']}
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                    />
                    <Bar dataKey="totalAmount" radius={[4, 4, 0, 0]} barSize={40}>
                      {reportData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vendedor</TableHead>
                    <TableHead className="text-right">Ventas Realizadas</TableHead>
                    <TableHead className="text-right">Monto Total</TableHead>
                    <TableHead className="text-right">Promedio x Venta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reportData.map((item) => (
                    <TableRow key={item.sellerId}>
                      <TableCell className="font-medium">{item.sellerName}</TableCell>
                      <TableCell className="text-right">{item.salesCount}</TableCell>
                      <TableCell className="text-right font-bold text-primary">{formatCurrency(item.totalAmount)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{formatCurrency(item.averageSale)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="h-[300px] flex flex-col items-center justify-center text-muted-foreground border border-dashed rounded-lg">
              <BarChart3 className="h-12 w-12 mb-2 opacity-20" />
              <p>No se encontraron ventas para este periodo.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
