import { myOrders } from "@/lib/account";
import { OrderList } from "@/components/account/order-list";

export const metadata = { title: "My orders", robots: { index: false } };

export default async function OrdersPage() {
  const { orders } = await myOrders();
  return (<div><h1 className="display-md mb-8">Orders</h1><OrderList orders={orders} /></div>);
}
