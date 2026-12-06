import { GraduationCap, ShoppingBag } from 'lucide-react';
import PortalHub from '../components/layout/PortalHub';

const AREAS = [
  { title: 'School', description: 'Applications, students, teachers, scheduling, certificates', icon: GraduationCap, href: '/admin' },
  { title: 'Store', description: 'Products, orders and deliveries', icon: ShoppingBag, href: '/store/admin' },
];

export default function RegistrarHub() {
  return <PortalHub title="Registrar" areas={AREAS} />;
}
