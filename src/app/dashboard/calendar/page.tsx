
"use client";
import { useState, useMemo } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PlusCircle, AlertCircle, Gift } from "lucide-react";
import { format, isSameDay, isBefore, startOfDay, parseISO, setYear, isValid } from "date-fns";
import { es } from 'date-fns/locale';
import { useCollection, useFirestore, useMemoFirebase } from "@/firebase";
import { collection, query, where } from "firebase/firestore";
import type { CalendarEvent, CustomerProfile } from "@/lib/types";
import { useBranch, useCurrentDashboardUser } from "../layout";

export default function CalendarioPage() {
  const [date, setDate] = useState<Date | undefined>(new Date());
  const firestore = useFirestore();
  const { activeBranchId, isBranchLoading } = useBranch();
  const { isOwner, isLoading: isUserLoading } = useCurrentDashboardUser();

  // Fetch standard calendar events (Payment Due, etc.)
  const calendarEventsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collection(firestore, 'calendar_events');
    if (activeBranchId) return query(collection(firestore, 'calendar_events'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);
  const { data: allCalendarEvents, isLoading: isLoadingEvents } = useCollection<CalendarEvent>(calendarEventsQuery);

  // Fetch customers to extract birthdays
  const customersQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collection(firestore, 'customer_profiles');
    if (activeBranchId) return query(collection(firestore, 'customer_profiles'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);
  const { data: allCustomers, isLoading: isLoadingCustomers } = useCollection<CustomerProfile>(customersQuery);

  const enrichedEvents = useMemo(() => {
    const events: any[] = [];
    const currentYear = new Date().getFullYear();

    // 1. Add standard calendar events
    if (allCalendarEvents) {
      allCalendarEvents.forEach(event => {
        if (!isOwner && event.branchId !== activeBranchId) return;
        if (isOwner && event.branchId !== activeBranchId && event.branchId !== 'main' && !!event.branchId) return;

        let status: 'pending' | 'paid' | 'overdue' = 'pending';
        const eventDate = parseISO(event.date);
        if (event.isCompleted) {
          status = 'paid';
        } else if (isBefore(eventDate, startOfDay(new Date()))) {
          status = 'overdue';
        }
        events.push({ ...event, status, type: 'standard' });
      });
    }

    // 2. Add birthdays from customers
    if (allCustomers) {
      allCustomers.forEach(customer => {
        if (!customer.birthDate || customer.isDeleted) return;
        
        // Parse birth date and adjust to current year to show on calendar
        const bDate = parseISO(customer.birthDate);
        if (isValid(bDate)) {
          const birthdayThisYear = setYear(bDate, currentYear);
          
          events.push({
            id: `bday-${customer.id}`,
            title: `Cumpleaños: ${customer.fullName}`,
            description: `Celebrando un año más de vida.`,
            date: birthdayThisYear.toISOString(),
            status: 'birthday',
            type: 'birthday'
          });
        }
      });
    }

    return events;
  }, [allCalendarEvents, allCustomers, activeBranchId, isOwner]);

  const eventDays = useMemo(() => enrichedEvents.map(event => parseISO(event.date)), [enrichedEvents]);

  const selectedDayEvents = date
    ? enrichedEvents.filter(event => isSameDay(parseISO(event.date), date))
    : [];

  const getStatusBadge = (event: any) => {
    switch (event.status) {
      case 'paid':
        return <Badge variant="secondary">Pagado</Badge>;
      case 'overdue':
        return <Badge variant="destructive" className="gap-1"><AlertCircle className="h-3 w-3"/>Vencido</Badge>;
      case 'pending':
        return <Badge variant="outline">Pendiente</Badge>;
      case 'birthday':
        return <Badge className="gap-1 bg-primary text-primary-foreground hover:bg-primary/90"><Gift className="h-3 w-3"/> Cumpleaños</Badge>;
      default:
        return null;
    }
  };

  const finalIsLoading = isLoadingEvents || isLoadingCustomers || isBranchLoading || isUserLoading;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
          <div>
              <h2 className="text-3xl font-bold font-headline tracking-tight">Calendario de Eventos</h2>
              <p className="text-muted-foreground">Vencimientos de créditos y cumpleaños de clientes.</p>
          </div>
          <Button>
              <PlusCircle className="mr-2 h-4 w-4" /> Nuevo Evento
          </Button>
      </div>
      <div className="grid gap-6 md:grid-cols-1 lg:grid-cols-3">
          <Card className="lg:col-span-2">
              <CardContent className="p-2">
              <Calendar
                  mode="single"
                  selected={date}
                  onSelect={setDate}
                  className="w-full"
                  locale={es}
                  modifiers={{ hasEvent: eventDays }}
                  modifiersClassNames={{ hasEvent: 'has-event' }}
                  styles={{ day: { position: 'relative' } }}
              />
              <style jsx global>{`
                  .has-event:not([aria-selected])::after {
                      content: ''; display: block; position: absolute; bottom: 4px;
                      left: 50%; transform: translateX(-50%);
                      width: 6px; height: 6px; border-radius: 50%;
                      background-color: hsl(var(--primary));
                  }
                  .has-event[aria-selected=true]::after {
                       background-color: hsl(var(--primary-foreground));
                  }
              `}</style>
              </CardContent>
          </Card>
          <Card>
              <CardHeader>
                  <CardTitle className="font-headline">
                     Eventos para {date ? format(date, "PPP", { locale: es }) : "Hoy"}
                  </CardTitle>
                  <CardDescription>Detalles de los eventos del día.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                  {finalIsLoading ? <p>Cargando eventos...</p> : 
                  selectedDayEvents.length > 0 ? (
                      selectedDayEvents.map(event => (
                          <div key={event.id} className={`p-3 rounded-lg border ${event.type === 'birthday' ? 'bg-primary/5 border-primary/20' : 'bg-card-foreground/5'}`}>
                              <div className="flex justify-between items-start">
                                  <div>
                                      <p className="font-semibold">{event.title}</p>
                                      <p className="text-sm text-muted-foreground">{event.description}</p>
                                  </div>
                                  {getStatusBadge(event)}
                              </div>
                          </div>
                      ))
                  ) : (
                      <p className="text-sm text-muted-foreground text-center pt-8">No hay eventos para este día.</p>
                  )}
              </CardContent>
          </Card>
      </div>
    </div>
  );
}
