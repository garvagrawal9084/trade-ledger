import { Text, View } from "react-native";
import { MasterListScreen } from "@/features/master-data/list-screen";
import { formatMoney } from "@/utils/money";
import { productsApi, type Product } from "./api";

function ProductDetails({ product }: { product: Product }) {
  const discount = product.defaultLess;
  const discountLabel = !discount ? "Not configured" : discount.type === "none" ? "None"
    : discount.type === "percentage" ? `${discount.percentage}%`
    : `${formatMoney(discount.amountMinor, product.currency)} ${discount.type === "perUnit" ? "per unit" : "per line"}`;

  return (
    <View className="gap-1">
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        <Text className="text-sm text-muted dark:text-muted-dark">Purchase <Text className="font-semibold text-ink dark:text-ink-dark">{formatMoney(product.defaultPurchasePriceMinor, product.currency)}</Text></Text>
        <Text className="text-sm text-muted dark:text-muted-dark">Sale <Text className="font-semibold text-ink dark:text-ink-dark">{formatMoney(product.defaultSalePriceMinor, product.currency)}</Text></Text>
      </View>
      <Text className="text-sm text-muted dark:text-muted-dark">{product.unit ? `${product.unit} · ` : ""}LESS: {discountLabel}</Text>
    </View>
  );
}

export function ProductList() {
  return <MasterListScreen api={productsApi} singular="product" plural="products"
    createHref="/purchases/products/new" editHref={id => ({ pathname: "/purchases/products/[id]", params: { id } })}
    details={product => <ProductDetails product={product} />} />;
}
