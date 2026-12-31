import { Text, View } from "react-native";
import { MasterListScreen } from "@/features/master-data/list-screen";
import { tabularNums } from "@/theme/tokens";
import { formatMoney } from "@/utils/money";
import { productsApi, type Product } from "./api";

function ProductDetails({ product }: { product: Product }) {
  const discount = product.defaultLess;
  const discountLabel = !discount ? "Not configured" : discount.type === "none" ? "None"
    : discount.type === "percentage" ? `${discount.percentage}%`
    : `${formatMoney(discount.amountMinor, product.currency)} ${discount.type === "perUnit" ? "per unit" : "per line"}`;

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-x-6 gap-y-2">
        <View className="gap-0.5">
          <Text className="text-xs font-medium text-muted dark:text-muted-dark">Purchase</Text>
          <Text className="text-base font-bold text-ink dark:text-ink-dark" style={tabularNums}>
            {formatMoney(product.defaultPurchasePriceMinor, product.currency)}
          </Text>
        </View>
        <View className="gap-0.5">
          <Text className="text-xs font-medium text-muted dark:text-muted-dark">Sale</Text>
          <Text className="text-base font-bold text-accent dark:text-accent-dark" style={tabularNums}>
            {formatMoney(product.defaultSalePriceMinor, product.currency)}
          </Text>
        </View>
      </View>
      <Text className="text-xs text-muted dark:text-muted-dark">
        {product.unit ? `${product.unit} · ` : ""}LESS: {discountLabel}
      </Text>
    </View>
  );
}

export function ProductList() {
  return <MasterListScreen api={productsApi} singular="product" plural="products"
    createHref="/purchases/products/new" editHref={id => ({ pathname: "/purchases/products/[id]", params: { id } })}
    recordIcon={{ ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" }}
    tone="violet"
    details={product => <ProductDetails product={product} />} />;
}
