
export const topNavItems = [
  { href: '/dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { href: '/dashboard/sales', label: 'Ventas', icon: 'ShoppingCart' },
  { href: '/dashboard/customers', label: 'Clientes', icon: 'Users' },
  { href: '/dashboard/inventory', label: 'Inventario', icon: 'Boxes' },
  { href: '/dashboard/closing', label: 'Cierre de Caja', icon: 'ClipboardCheck' },
];

export const sidebarNavItems = [
  { href: '/dashboard/calendar', label: 'Calendario', icon: 'Calendar' },
  { href: '/dashboard/finance', label: 'Finanzas', icon: 'Landmark' },
  { href: '/dashboard/reports', label: 'Reportes', icon: 'FileText' },
  { href: '/dashboard/suppliers', label: 'Proveedores', icon: 'Package', roles: ['Owner', 'Manager'] },
  { href: '/dashboard/employees', label: 'Personal', icon: 'UserCog', roles: ['Owner', 'Manager'] },
  { href: '/dashboard/settings', label: 'Ajustes', icon: 'Settings', roles: ['Owner'] },
];

export const navItems = [...topNavItems, ...sidebarNavItems];

const now = new Date();
const year = now.getFullYear();
const month = (now.getMonth() + 1).toString().padStart(2, '0');

export const calendarEvents = [
    { id: '1', date: `${year}-${month}-05`, title: 'Pago Pendiente: Carlos Sanchez', description: 'Vencimiento de cuota', status: 'pending' },
    { id: '2', date: `${year}-${month}-15`, title: 'Pago Recibido: Juana P.', description: 'Abono a crédito', status: 'paid' },
    { id: '3', date: `${year}-${month}-25`, title: 'Vencimiento: Mario G.', description: 'Vencimiento de cuota', status: 'pending' },
    { id: '4', date: `${year}-${month}-25`, title: 'Vencimiento: Luisa F.', description: 'Vencimiento de cuota', status: 'pending' },
];
