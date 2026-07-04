import { NavLink, Outlet } from "react-router-dom";
import { useCurrentUser, useSignOut } from "../hooks/useAuth";

const LINKS = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/trainings/new", label: "Create Training" },
  { to: "/reports", label: "Reports" },
  { to: "/assistant", label: "AI Assistant" },
];

export function Layout() {
  const { data: user } = useCurrentUser();
  const signOut = useSignOut();

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-r border-slate-200 bg-white p-4">
        <h1 className="mb-6 text-sm font-bold uppercase tracking-wide text-slate-500">L&D Feedback Mgr</h1>
        <nav className="space-y-1">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm font-medium ${isActive ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        {user && (
          <div className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">
            <p className="truncate font-medium text-slate-700">{user.name}</p>
            <p className="truncate">{user.email}</p>
            <button onClick={() => signOut.mutate()} className="mt-2 text-brand-600 hover:underline">
              Sign out
            </button>
          </div>
        )}
      </aside>
      <main className="flex-1 overflow-y-auto p-6">
        <Outlet />
      </main>
    </div>
  );
}
