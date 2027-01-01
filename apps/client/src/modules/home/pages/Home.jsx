import { Suspense } from 'react';
import { Outlet } from 'react-router';

import NavBar from '../components/Navbar';
import SideBar from '../components/SideBar';
import { Spinner } from '../../../components/loader/Spinner';
import { useHomeData } from '../hooks/useHomeData';

const Home = () => {
  const { settings, dataCountStock } = useHomeData();

  return (
    <div className="flex flex-col w-full h-screen">
      <header className="flex items-center justify-between px-4 py-3 shadow-sm bg-primary text-primary-foreground md:px-6">
        <NavBar />
      </header>
      <div className="flex flex-1">
        <div className="flex-col hidden p-4 shadow-sm lg:flex bg-background">
          <nav className="flex flex-col gap-2">
            <SideBar
              dataCountStock={dataCountStock}
              displaySettings={settings}
            />
          </nav>
        </div>
        <div className="flex-1 p-4 overflow-auto md:p-6">
          <main className="flex flex-col flex-1">
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          </main>
          <div className="mt-4">{/* graficos */}</div>
        </div>
      </div>
    </div>
  );
};

export default Home;
