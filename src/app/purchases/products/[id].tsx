import { useLocalSearchParams } from "expo-router";
import { ProductForm } from "@/features/products/product-form";

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProductForm key={id} id={id} />;
}
