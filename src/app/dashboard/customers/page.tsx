'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { MoreHorizontal, Search, AlertCircle, TrendingUp } from 'lucide-react';
import { AddCustomerDialog } from './components/add-customer-dialog';
import { EditCustomerDialog } from './components/edit-customer-dialog';
import { DeleteCustomerAlert } from './components/delete-customer-alert';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup, getDocs, query, where } from 'firebase/firestore';
import type { CustomerProfile, CreditRecord } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { useBranch } from '../layout';

type CustomerWithDebt = CustomerProfile & { isDelinquent?: boolean };
type CustomerWithAllData = CustomerWithDebt & { effectivePoints: number };


export default function CustomersPage() {
  const [isMounted, setIsMounted] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('createdAt_desc');
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<{ id: string; fullName: string } | null>(null);
  const [customersWithDebt, setCustomersWithDebt] = useState<CustomerWithDebt[]>([]);
  
  const firestore = useFirestore();
  const { isBranchLoading } = useBranch();

  const customersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'customer_profiles') : null), [firestore]);
  const { data: customerList, isLoading: isLoadingCustomers, refetch } = useCollection<CustomerProfile>(customersQuery);

  const creditsQuery = useMemoFirebase(() => (firestore ? collectionGroup(firestore, 'credit_records') : null), [firestore]);
  const { data: allCredits, isLoading: isLoadingCredits } = useCollection<CreditRecord>(creditsQuery);

  useEffect(() => { setIsMounted(true); }, []);

  useEffect(() => {
    if (customerList && allCredits) {
      const delinquentMap = new Map<string, boolean>();
      allCredits.forEach(credit => {
        if (!credit.isPaid && new Date(credit.dueDate) < new Date()) {
          delinquentMap.set(credit.customerProfileId, true);
        }
      });
      const updatedCustomers = customerList.map(c => ({
        ...c,
        isDelinquent: delinquentMap.has(c.id),
      }));
      setCustomersWithDebt(updatedCustomers);
    } else if (customerList) {
      setCustomersWithDebt(customerList);
    }
  }, [customerList, allCredits]);

  const formatCurrency = (value?: number) => `L ${(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const formatDate = (isoString?: string) => isoString ? new Date(isoString).toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A';

  const filteredAndSortedCustomers = useMemo(() => {
    const activeCustomers = customersWithDebt.filter(c => !c.isDeleted);
    
    const customersWithAllData: CustomerWithAllData[] = activeCustomers.map(customer => {
        const oneYearInMillis = 365 * 24 * 60 * 60 * 1000;
        const lastPurchaseTime = customer.lastPurchaseDate ? new Date(customer.lastPurchaseDate).getTime() : 0;
        const now = new Date().getTime();
        const isExpired = lastPurchaseTime > 0 && (now - lastPurchaseTime > oneYearInMillis);
        return {
            ...customer,
            effectivePoints: isExpired ? 0 : customer.accumulatedPoints
        };
    });

    const filtered = customersWithAllData.filter(customer =>
        customer.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        customer.identityNumber.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'totalSpent_desc': return (b.totalSpent || 0) - (a.totalSpent || 0);
        case 'createdAt_asc': return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'name_asc': return a.fullName.localeCompare(b.fullName);
        case 'createdAt_desc': default: return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [customersWithDebt, searchTerm, sortBy]);
  
  const handleSuccess = () => {
    refetch();
  };

  const isLoading = isLoadingCustomers || isLoadingCredits || isBranchLoading;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-2">
            <CardTitle>Clientes</CardTitle>
            <CardDescription>Administre sus clientes y vea su historial de compras.</CardDescription>
          </div>
          <div className="flex flex-col-reverse items-stretch gap-4 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input type="search" placeholder="Buscar por nombre o identidad..." className="w-full rounded-lg bg-background pl-8 md:w-[200px] lg:w-[250px]" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Ordenar por" /></SelectTrigger>
              <SelectContent>
                  <SelectItem value="createdAt_desc">Más Recientes</SelectItem>
                  <SelectItem value="createdAt_asc">Más Antiguos</SelectItem>
                  <SelectItem value="totalSpent_desc">Mejores Clientes</SelectItem>
                  <SelectItem value="name_asc">Orden Alfabético</SelectItem>
              </SelectContent>
            </Select>
            {isMounted && <AddCustomerDialog onSuccess={handleSuccess} />}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Gasto Total</TableHead>
                <TableHead>Puntos</TableHead>
                <TableHead>Miembro Desde</TableHead>
                <TableHead><span className="sr-only">Acciones</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
              ))}
              {!isLoading && filteredAndSortedCustomers.map((customer) => (
                <TableRow key={customer.id} className={customer.isDelinquent ? 'bg-destructive/10' : ''}>
                  <TableCell>
                    <div className="flex items-center gap-4">
                      <Avatar className="h-9 w-9"><AvatarFallback>{customer.fullName.charAt(0)}</AvatarFallback></Avatar>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {customer.fullName}
                          {customer.isWholesaler && <Badge variant="secondary" className="bg-primary/20 text-primary border-primary/30 h-5 px-1.5"><TrendingUp className="h-3 w-3 mr-1" /> Mayorista</Badge>}
                          {customer.isDelinquent && <Badge variant="destructive" className='gap-1'><AlertCircle className='h-3 w-3'/> Moroso</Badge>}
                        </div>
                        <div className="text-sm text-muted-foreground">{customer.identityNumber}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{formatCurrency(customer.totalSpent)}</TableCell>
                  <TableCell>{formatCurrency(customer.effectivePoints)}</TableCell>
                  <TableCell>{formatDate(customer.createdAt)}</TableCell>
                  <TableCell>
                    {isMounted && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button aria-haspopup="true" size="icon" variant="ghost"><MoreHorizontal className="h-4 w-4" /><span className="sr-only">Toggle menu</span></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="font-body">
                          <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                          <DropdownMenuItem asChild><Link href={`/dashboard/customers/${customer.id}`}>Ver Perfil</Link></DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setEditingCustomer(customer)}>Editar</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600 focus:text-red-600 focus:bg-red-50" onSelect={() => setDeletingCustomer({id: customer.id, fullName: customer.fullName})}>Eliminar</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!isLoading && filteredAndSortedCustomers.length === 0 && <div className="text-center p-8 text-muted-foreground">No hay clientes que coincidan con su búsqueda.</div>}
        </CardContent>
      </Card>
      {isMounted && (
        <>
          <EditCustomerDialog open={!!editingCustomer} onOpenChange={(isOpen) => !isOpen && setEditingCustomer(null)} customer={editingCustomer} onSuccess={handleSuccess} />
          <DeleteCustomerAlert open={!!deletingCustomer} onOpenChange={(isOpen) => !isOpen && setDeletingCustomer(null)} customer={deletingCustomer} onSuccess={handleSuccess} />
        </>
      )}
    </>
  );
}
