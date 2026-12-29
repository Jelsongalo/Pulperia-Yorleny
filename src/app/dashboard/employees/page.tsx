'use client';

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Building } from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import Link from 'next/link';
import { useCollection, useFirestore, useMemoFirebase } from "@/firebase";
import { collection, query, where } from "firebase/firestore";
import type { UserProfile, Branch } from "@/lib/types";
import { AddEmployeeDialog } from "./components/add-employee-dialog";
import { DeleteEmployeeAlert } from "./components/delete-employee-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentDashboardUser, useBranch } from "../layout";

export default function EmployeesPage() {
  const [isMounted, setIsMounted] = useState(false);
  const [deletingEmployee, setDeletingEmployee] = useState<UserProfile | null>(null);
  
  const firestore = useFirestore();
  const { isOwner, isManager, isLoading: isLoadingProfile } = useCurrentDashboardUser();
  const { activeBranchId, isBranchLoading, branches } = useBranch();

  const canManageEmployees = isOwner || isManager;

  const employeesQuery = useMemoFirebase(
    () => {
        if (!firestore || !canManageEmployees) return null;
        if (isOwner && !activeBranchId) {
            // Owner with no branch selected, show all
            return collection(firestore, 'users');
        }
        if (activeBranchId) {
            return query(collection(firestore, 'users'), where('assignedBranchId', '==', activeBranchId))
        }
        return null;
    },
    [firestore, canManageEmployees, isOwner, activeBranchId]
  );
  const { data: employeeList, isLoading: isLoadingEmployees, refetch } = useCollection<UserProfile>(employeesQuery);

  const activeEmployees = useMemo(() => {
    return employeeList?.filter(emp => !emp.isDeleted) || [];
  }, [employeeList]);
  
  const branchMap = useMemo(() => new Map(branches.map(b => [b.id, b.name])), [branches]);

  useEffect(() => {
    setIsMounted(true);
  }, []);
  
  const isLoading = isLoadingEmployees || isLoadingProfile || isBranchLoading;

  return (
    <>
    <Card>
      <CardHeader className="flex flex-row items-center">
        <div className="grid gap-2">
            <CardTitle>Personal</CardTitle>
            <CardDescription>Administre los perfiles y roles de su personal.</CardDescription>
        </div>
        <div className="ml-auto flex items-center gap-2">
            {isMounted && canManageEmployees && <AddEmployeeDialog onSuccess={refetch} />}
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Sucursal</TableHead>
              <TableHead><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell><Skeleton className="h-9 w-full" /></TableCell>
                <TableCell><Skeleton className="h-9 w-full" /></TableCell>
                <TableCell><Skeleton className="h-9 w-full" /></TableCell>
                <TableCell><Skeleton className="h-9 w-9" /></TableCell>
              </TableRow>
            ))}
            {activeEmployees.map((employee) => (
              <TableRow key={employee.id}>
                <TableCell>
                  <div className="flex items-center gap-4">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={employee.profilePictureUrl} alt={employee.firstName} />
                      <AvatarFallback>{employee.firstName?.charAt(0)}{employee.lastName?.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-medium">{employee.firstName} {employee.lastName}</div>
                      <div className="text-sm text-muted-foreground">{employee.email}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{employee.role}</Badge>
                </TableCell>
                <TableCell>
                  <div className='flex items-center gap-2 text-sm'>
                    <Building className="h-4 w-4 text-muted-foreground"/>
                    {branchMap.get(employee.assignedBranchId) || 'N/A'}
                  </div>
                </TableCell>
                <TableCell>
                  {isMounted && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button aria-haspopup="true" size="icon" variant="ghost">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Toggle menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="font-body">
                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                        <DropdownMenuItem asChild><Link href={`/dashboard/employees/${employee.id}`}>Ver Perfil</Link></DropdownMenuItem>
                         {canManageEmployees && (
                            <>
                                <DropdownMenuItem asChild><Link href={`/dashboard/employees/${employee.id}`}>Editar</Link></DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-red-600 focus:text-red-600 focus:bg-red-50" onSelect={() => setDeletingEmployee(employee)}>Eliminar</DropdownMenuItem>
                            </>
                         )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
         {!isLoading && activeEmployees.length === 0 && (
          <div className="text-center p-8 text-muted-foreground">
            No hay empleados en esta sucursal.
          </div>
        )}
      </CardContent>
    </Card>
    {isMounted && deletingEmployee && (
        <DeleteEmployeeAlert 
            open={!!deletingEmployee}
            onOpenChange={(isOpen) => !isOpen && setDeletingEmployee(null)}
            employee={deletingEmployee}
            onSuccess={() => {
              setDeletingEmployee(null);
              refetch();
            }}
        />
    )}
    </>
  );
}
