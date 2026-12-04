import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppView, UserProfile } from '../types';

interface NavbarProps {
  user: UserProfile | null;
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
}

export function Navbar({ user, activeView, onNavigate, onLogout }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (view: AppView) => {
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  const navBtnClass = (isActive: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
      isActive
        ? 'border border-[#D64576] bg-[#FFF0F5] text-[#A82454] font-semibold'
        : 'text-[#3A222D] hover:text-[#B83260] hover:bg-[#FDF2F6]'
    }`;

  const canScan = user?.role === 'staff' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';

  return (
    <header className="no-print sticky top-0 z-40 bg-[#FFFDFB]/95 backdrop-blur-md border-b border-[#EBD8CE]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Left Brand matching screenshots */}
        <button
          type="button"
          onClick={() => handleNav('events')}
          className="flex items-center gap-3 text-left cursor-pointer group shrink-0"
        >
          <div className="bg-white border border-[#E7CFC3] rounded-lg px-2.5 py-1.5 shadow-xs flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-[#C83E70] to-[#E58AA8] flex items-center justify-center text-white font-display font-extrabold text-[10px] tracking-tight leading-none">
              IBA
            </div>
            <div className="hidden xs:flex sm:flex flex-col leading-[1.05] text-[9px] font-semibold text-[#5E3A47] border-l border-[#EEDBD1] pl-2">
              <span>Institute of</span>
              <span>Emerging</span>
              <span>Technologies</span>
            </div>
          </div>
          <div>
            <div className="font-display font-extrabold text-[15px] tracking-tight text-[#2D1B24] group-hover:text-[#C83E70] transition-colors leading-tight">
              SIBA IET KHP
            </div>
            <div className="text-[11px] font-medium text-[#7D5B67] leading-tight">
              Event Portal
            </div>
          </div>
        </button>

        {/* Right Navigation matching screenshots */}
        <nav className="hidden md:flex items-center gap-2" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => handleNav('events')}
            className={navBtnClass(activeView === 'events' || activeView === 'booking')}
          >
            Events
          </button>

          {user && (
            <button
              type="button"
              onClick={() => handleNav('tickets')}
              className={navBtnClass(activeView === 'tickets')}
            >
              My tickets
            </button>
          )}

          {canScan && (
            <button
              type="button"
              onClick={() => handleNav('verify')}
              className={navBtnClass(activeView === 'verify')}
            >
              Scan entry
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={navBtnClass(activeView === 'admin')}
            >
              Admin
            </button>
          )}

          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('profile')}
                className={navBtnClass(activeView === 'profile')}
                title="View & edit your student profile"
              >
                {user.full_name}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-[#6E4D59] hover:text-[#B83260] hover:bg-[#FDF2F6] transition-colors cursor-pointer"
              >
                Log out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className={navBtnClass(activeView === 'auth')}
            >
              Log in
            </button>
          )}
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle menu"
          className="md:hidden p-2 rounded-lg border border-[#E5CEC2] bg-[#FFF8F4] text-[#3A222D] cursor-pointer"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#EBD8CE] bg-[#FFFDFB] px-4 py-3 space-y-1.5">
          <button
            type="button"
            onClick={() => handleNav('events')}
            className={`w-full text-left ${navBtnClass(activeView === 'events' || activeView === 'booking')}`}
          >
            Events
          </button>
          {user && (
            <button
              type="button"
              onClick={() => handleNav('tickets')}
              className={`w-full text-left ${navBtnClass(activeView === 'tickets')}`}
            >
              My tickets
            </button>
          )}
          {canScan && (
            <button
              type="button"
              onClick={() => handleNav('verify')}
              className={`w-full text-left ${navBtnClass(activeView === 'verify')}`}
            >
              Scan entry
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`w-full text-left ${navBtnClass(activeView === 'admin')}`}
            >
              Admin
            </button>
          )}
          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('profile')}
                className={`w-full text-left ${navBtnClass(activeView === 'profile')}`}
              >
                Profile ({user.full_name})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="w-full text-left px-3.5 py-1.5 rounded-lg text-sm font-medium text-[#A82454] hover:bg-[#FFF0F5] cursor-pointer"
              >
                Log out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className={`w-full text-left ${navBtnClass(activeView === 'auth')}`}
            >
              Log in
            </button>
          )}
        </div>
      )}
    </header>
  );
}
