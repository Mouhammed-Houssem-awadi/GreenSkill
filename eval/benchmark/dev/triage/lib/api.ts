export const getUser = async (id: string) => (await fetch('/api/users/' + id)).json();
export const fetchOrders = async (id: string) => (await fetch('/api/orders/' + id)).json();
