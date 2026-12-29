import { GeneralNotes } from './components/general-notes';
import { AuditLog } from './components/audit-log';
import { ProfitabilityReport } from './components/profitability-report';
import { MissingProductsReport } from './components/missing-products-report';
import { DebtReminders } from './components/debt-reminders';
import { EmployeeSalesReport } from './components/employee-sales-report';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function ReportsPage() {
  return (
    <div className="flex justify-center items-start pt-8">
      <Tabs defaultValue="profitability" className="w-full max-w-6xl">
        <TabsList className="grid w-full grid-cols-6">
          <TabsTrigger value="profitability">Rentabilidad</TabsTrigger>
          <TabsTrigger value="employee-sales">Ventas x Personal</TabsTrigger>
          <TabsTrigger value="reminders">Cobranza IA</TabsTrigger>
          <TabsTrigger value="missing">Faltantes</TabsTrigger>
          <TabsTrigger value="notes">Notas</TabsTrigger>
          <TabsTrigger value="audit">Bitácora</TabsTrigger>
        </TabsList>
        <TabsContent value="profitability">
            <ProfitabilityReport />
        </TabsContent>
        <TabsContent value="employee-sales">
            <EmployeeSalesReport />
        </TabsContent>
        <TabsContent value="reminders">
            <DebtReminders />
        </TabsContent>
        <TabsContent value="missing">
            <MissingProductsReport />
        </TabsContent>
        <TabsContent value="notes">
            <GeneralNotes />
        </TabsContent>
        <TabsContent value="audit">
            <AuditLog />
        </TabsContent>
      </Tabs>
    </div>
  );
}
