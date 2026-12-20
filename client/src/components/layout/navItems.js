import { LayoutDashboard, Search, Package, ArrowLeftRight, Users, Bell, User } from 'lucide-react';

export const navItems = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, phase: 6 },
  { label: 'Explore', to: '/explore', icon: Search, phase: 3 },
  { label: 'My Listings', to: '/my-listings', icon: Package, phase: 3 },
  { label: 'Borrowing', to: '/borrowing', icon: ArrowLeftRight, phase: 4 },
  { label: 'Communities', to: '/communities', icon: Users, phase: 2 },
  { label: 'Notifications', to: '/notifications', icon: Bell, phase: 4 },
  { label: 'Profile', to: '/profile', icon: User, phase: 2 },
];
