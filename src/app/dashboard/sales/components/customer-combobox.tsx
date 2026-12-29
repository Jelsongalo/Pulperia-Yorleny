'use client';

import * as React from 'react';
import { Check, ChevronsUpDown, UserPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { AddCustomerDialog } from '../../customers/components/add-customer-dialog';
import type { CustomerProfile } from '@/lib/types';

interface CustomerComboboxProps {
  customers: CustomerProfile[];
  value: string;
  onChange: (value: string) => void;
}

export function CustomerCombobox({
  customers,
  value,
  onChange,
}: CustomerComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [addCustomerOpen, setAddCustomerOpen] = React.useState(false);

  // Add identityNumber to options for searching
  const customerOptions = [
    { value: 'anonymous', label: 'Cliente Anónimo', identityNumber: null },
    ...customers.map((c) => ({
      value: c.id,
      label: c.fullName,
      identityNumber: c.identityNumber,
    })),
  ];

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between"
          >
            {value
              ? customerOptions.find((c) => c.value === value)?.label
              : 'Seleccionar cliente...'}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[300px] p-0">
          <Command
            filter={(value, search) => {
              // The value is a concatenation of label and identity number
              // Allows searching by either
              if (value.toLowerCase().includes(search.toLowerCase())) return 1;
              return 0;
            }}
          >
            <CommandInput placeholder="Buscar por nombre o ID..." />
            <CommandList>
              <CommandEmpty>
                <div className="p-4 text-sm text-center">
                  <p>No se encontró el cliente.</p>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => {
                      setOpen(false);
                      setAddCustomerOpen(true);
                    }}
                  >
                    <UserPlus className="mr-2 h-4 w-4" />
                    Crear Nuevo Cliente
                  </Button>
                </div>
              </CommandEmpty>
              <CommandGroup>
                {customerOptions.map((customer) => (
                  <CommandItem
                    key={customer.value}
                    value={`${customer.label} ${customer.identityNumber || ''}`}
                    onSelect={() => {
                      onChange(customer.value);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        'mr-2 h-4 w-4',
                        value === customer.value ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                    {/* Render name and ID */}
                    <div className="flex flex-col">
                      <span>{customer.label}</span>
                      {customer.identityNumber && (
                        <span className="text-xs text-muted-foreground">
                          {customer.identityNumber}
                        </span>
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {/* The `AddCustomerDialog` from the customers page is now controlled */}
      <AddCustomerDialog
        open={addCustomerOpen}
        onOpenChange={setAddCustomerOpen}
        onSuccess={() => {
          /* The real-time listener from useCollection will handle the update */
        }}
      />
    </>
  );
}
