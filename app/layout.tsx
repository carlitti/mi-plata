import './globals.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'Mi Plata · Tu dinero en orden',description:'Organiza tu sueldo, cuida tus gastos y acércate a lo que sueñas.',manifest:'/manifest.json',icons:{apple:'/icon-180.png',icon:'/icon-192.png'},appleWebApp:{capable:true,title:'Mi Plata',statusBarStyle:'default'}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es"><body>{children}</body></html>}
