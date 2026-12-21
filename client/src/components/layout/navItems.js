import { LayoutDashboard, Search, Package, ArrowLeftRight, Users, Bell, User } from 'lucide-react';

export const navItems = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, phase: 6 },
  { label: 'Explore', to: '/explore', icon: Search },
  { label: 'My Listings', to: '/my-listings', icon: Package },
  { label: 'Borrowing', to: '/borrowing', icon: ArrowLeftRight },
  { label: 'Communities', to: '/communities', icon: Users },
  { label: 'Notifications', to: '/notifications', icon: Bell },
  { label: 'Profile', to: '/profile', icon: User },
];
