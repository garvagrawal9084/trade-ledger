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
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-x-5 gap-y-2">
        <View className="gap-0.5">
          <Text className="text-xs text-muted dark:text-muted-dark">Purchase</Text>
          <Text className="text-sm font-semibold text-ink dark:text-ink-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(product.defaultPurchasePriceMinor, product.currency)}</Text>
        </View>
        <View className="gap-0.5">
          <Text className="text-xs text-muted dark:text-muted-dark">Sale</Text>
          <Text className="text-sm font-semibold text-ink dark:text-ink-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(product.defaultSalePriceMinor, product.currency)}</Text>
        </View>
      </View>
      <Text className="text-sm text-muted dark:text-muted-dark">{product.unit ? `${product.unit} · ` : ""}LESS: {discountLabel}</Text>
    </View>
  );
}

export function ProductList() {
  return <MasterListScreen api={productsApi} singular="product" plural="products"
    createHref="/purchases/products/new" editHref={id => ({ pathname: "/purchases/products/[id]", params: { id } })}
    recordIcon={{ ios: "shippingbox", android: "inventory_2", web: "inventory_2" }}
    details={product => <ProductDetails product={product} />} />;
}
