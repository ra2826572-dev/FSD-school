import type { Metadata } from 'next';
import { AdminPanelApp } from '../../components/AdminPanelApp';

export const metadata: Metadata = {
  title: 'Admin Panel — Greenfield High School',
  description: 'Restricted administrator login and school control panel.',
};

export default function AdminRoutePage() {
  return <AdminPanelApp />;
}
