import { useState, useEffect, useCallback } from "react";
import {
  reactExtension,
  useCartLines,
  useApplyCartLinesChange,
  useApi,
  useSettings,
  useTranslate,
  BlockStack,
  InlineStack,
  Button,
  Text,
  Image,
  Divider,
  Heading,
  SkeletonText,
  SkeletonImage,
  Banner,
  Badge,
  Box,
  InlineLayout,
} from "@shopify/ui-extensions-react/checkout";

// ─── Extension entry point ────────────────────────────────────────────────────
export default reactExtension("purchase.checkout.block.render", () => (
  <CheckoutUpsell />
));

// ─── Storefront API queries ───────────────────────────────────────────────────

/**
 * Query the product metafield that stores a manually-defined upsell product ID.
 * Namespace: checkout_upsell  Key: upsell_product_id
 */
const UPSELL_METAFIELD_QUERY = `
  query getUpsellMetafield($id: ID!) {
    product(id: $id) {
      metafield(namespace: "checkout_upsell", key: "upsell_product_id") {
        value
      }
    }
  }
`;

/**
 * Fetch full product details by GID.
 */
const PRODUCT_DETAILS_QUERY = `
  query getProductDetails($id: ID!) {
    product(id: $id) {
      id
      title
      availableForSale
      featuredImage {
        url
        altText
      }
      variants(first: 1) {
        nodes {
          id
          availableForSale
          price {
            amount
            currencyCode
          }
        }
      }
    }
  }
`;

/**
 * Shopify's native complementary product recommendations.
 */
const RECOMMENDATIONS_QUERY = `
  query getRecommendations($productId: ID!, $intent: ProductRecommendationIntent!) {
    productRecommendations(productId: $productId, intent: $intent) {
      id
      title
      availableForSale
      featuredImage {
        url
        altText
      }
      variants(first: 1) {
        nodes {
          id
          availableForSale
          price {
            amount
            currencyCode
          }
        }
      }
    }
  }
`;

// ─── Main component ───────────────────────────────────────────────────────────
function CheckoutUpsell() {
  const { query } = useApi();
  const cartLines = useCartLines();
  const applyCartLinesChange = useApplyCartLinesChange();
  const translate = useTranslate();

  // Extension settings (configured in checkout editor)
  const {
    heading_text,
    max_products,
    cta_text,
    show_price,
  } = useSettings();

  const headingText = heading_text || translate("heading");
  const ctaText = cta_text || translate("addButton");
  const maxProducts = max_products ? Number(max_products) : 2;
  const shouldShowPrice = show_price !== false; // default true

  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [addingId, setAddingId] = useState(null); // variantId being added
  const [addedIds, setAddedIds] = useState(new Set()); // successfully added

  // GIDs of products already in the cart
  const cartProductIds = cartLines.map((l) => l.merchandise.product.id);

  // ── Recommendation fetching ──────────────────────────────────────────────
  useEffect(() => {
    if (!cartLines.length) {
      setLoading(false);
      return;
    }
    fetchRecommendations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchRecommendations() {
    setLoading(true);
    setError(null);

    try {
      const collected = [];

      for (const line of cartLines) {
        if (collected.length >= maxProducts) break;
        const productId = line.merchandise.product.id;

        // 1. Check for a manual upsell rule stored in a product metafield
        const metafieldProduct = await tryManualUpsell(productId, cartProductIds, collected);
        if (metafieldProduct) {
          collected.push(metafieldProduct);
          continue;
        }

        // 2. Fall back to Shopify's COMPLEMENTARY recommendations
        const complementary = await tryRecommendations(
          productId,
          "COMPLEMENTARY",
          cartProductIds,
          collected,
          maxProducts - collected.length
        );
        collected.push(...complementary);

        if (collected.length < maxProducts) {
          // 3. Final fallback: RELATED recommendations
          const related = await tryRecommendations(
            productId,
            "RELATED",
            cartProductIds,
            collected,
            maxProducts - collected.length
          );
          collected.push(...related);
        }
      }

      setRecommendations(collected.slice(0, maxProducts));
    } catch (err) {
      console.error("[CheckoutUpsell] fetch error:", err);
      setError("Could not load recommendations.");
    } finally {
      setLoading(false);
    }
  }

  /** Try to fetch a manually-configured upsell from a product metafield. */
  async function tryManualUpsell(triggerProductId, alreadyInCart, alreadyCollected) {
    try {
      const { data } = await query(UPSELL_METAFIELD_QUERY, {
        variables: { id: triggerProductId },
      });
      const upsellId = data?.product?.metafield?.value;
      if (!upsellId) return null;

      // Skip if already in cart or already collected
      if (
        alreadyInCart.includes(upsellId) ||
        alreadyCollected.some((p) => p.id === upsellId)
      ) {
        return null;
      }

      const { data: detailData } = await query(PRODUCT_DETAILS_QUERY, {
        variables: { id: upsellId },
      });
      const product = detailData?.product;
      if (!product?.availableForSale) return null;
      if (!product.variants.nodes[0]?.availableForSale) return null;

      return product;
    } catch {
      return null;
    }
  }

  /** Fetch native Shopify recommendations, filtering out cart/collected items. */
  async function tryRecommendations(productId, intent, alreadyInCart, alreadyCollected, limit) {
    try {
      const { data } = await query(RECOMMENDATIONS_QUERY, {
        variables: { productId, intent },
      });
      const recs = data?.productRecommendations || [];
      return recs
        .filter(
          (p) =>
            p.availableForSale &&
            p.variants.nodes[0]?.availableForSale &&
            !alreadyInCart.includes(p.id) &&
            !alreadyCollected.some((c) => c.id === p.id)
        )
        .slice(0, limit);
    } catch {
      return [];
    }
  }

  // ── Add to cart ──────────────────────────────────────────────────────────
  const handleAdd = useCallback(
    async (variantId, productId) => {
      setAddingId(variantId);
      try {
        const result = await applyCartLinesChange({
          type: "addCartLine",
          merchandiseId: variantId,
          quantity: 1,
        });
        if (result.type === "success") {
          setAddedIds((prev) => new Set([...prev, variantId]));
          // Remove the added product from recommendations
          setRecommendations((prev) => prev.filter((p) => p.id !== productId));
        }
      } catch (err) {
        console.error("[CheckoutUpsell] addCartLine error:", err);
      } finally {
        setAddingId(null);
      }
    },
    [applyCartLinesChange]
  );

  // ── Render ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <BlockStack spacing="base">
        <SkeletonText inlineSize="medium" />
        <UpsellSkeleton />
        <UpsellSkeleton />
      </BlockStack>
    );
  }

  if (error) {
    return (
      <Banner status="warning">
        <Text>{error}</Text>
      </Banner>
    );
  }

  if (!recommendations.length) {
    return null; // Nothing to show — hide the block completely
  }

  return (
    <BlockStack spacing="base">
      <Heading level={2}>{headingText}</Heading>

      {recommendations.map((product, index) => {
        const variant = product.variants.nodes[0];
        if (!variant) return null;

        const isAdding = addingId === variant.id;
        const wasAdded = addedIds.has(variant.id);

        const formattedPrice =
          shouldShowPrice && variant.price
            ? formatCurrency(variant.price.amount, variant.price.currencyCode)
            : null;

        return (
          <Box key={product.id}>
            {index > 0 && <Divider />}
            <Box paddingBlockStart={index > 0 ? "base" : undefined}>
              <InlineLayout
                spacing="base"
                columns={["auto", "fill", "auto"]}
                blockAlignment="center"
              >
                {/* Product image */}
                {product.featuredImage ? (
                  <Image
                    source={product.featuredImage.url}
                    description={product.featuredImage.altText || product.title}
                    aspectRatio={1}
                    fit="contain"
                    accessibilityDescription={product.title}
                  />
                ) : (
                  <Box
                    background="color-gray-100"
                    minInlineSize="60"
                    minBlockSize="60"
                    borderRadius="base"
                  />
                )}

                {/* Product info */}
                <BlockStack spacing="extraTight">
                  <Text size="base" emphasis="bold">
                    {product.title}
                  </Text>
                  {formattedPrice && (
                    <Text size="small" appearance="subdued">
                      {formattedPrice}
                    </Text>
                  )}
                </BlockStack>

                {/* CTA button */}
                <Button
                  kind="secondary"
                  size="slim"
                  onPress={() => handleAdd(variant.id, product.id)}
                  loading={isAdding}
                  disabled={wasAdded || !variant.availableForSale}
                  accessibilityLabel={`${ctaText}: ${product.title}`}
                >
                  {wasAdded
                    ? translate("added")
                    : isAdding
                    ? translate("adding")
                    : ctaText}
                </Button>
              </InlineLayout>
            </Box>
          </Box>
        );
      })}
    </BlockStack>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(amount, currencyCode) {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
    }).format(parseFloat(amount));
  } catch {
    return `${currencyCode} ${amount}`;
  }
}

function UpsellSkeleton() {
  return (
    <InlineLayout spacing="base" columns={["auto", "fill", "auto"]} blockAlignment="center">
      <SkeletonImage aspectRatio={1} inlineSize={60} />
      <BlockStack spacing="extraTight">
        <SkeletonText inlineSize="large" />
        <SkeletonText inlineSize="small" />
      </BlockStack>
      <Box minInlineSize={80}>
        <SkeletonText inlineSize="fill" />
      </Box>
    </InlineLayout>
  );
}
