import "./style.css";
export const metadata = {title:"Vortex | Bike Studio", description:"Interactive XMCS road bike study"};
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
