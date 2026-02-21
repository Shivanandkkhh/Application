import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
import { useState, useCallback } from "react";
import {
  Page,
  Layout,
  Card,
  Button,
  BlockStack,
  InlineStack,
  Text,
  Thumbnail,
  EmptyState,
  ResourceList,
  ResourceItem,
  Avatar,
  Badge,
  Modal,
  TextField,
  Banner,
  Divider,
  Box,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const { shop } = session;

  const rules = await prisma.upsellRule.findMany({
    where: { shop },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });

  return json({ rules });
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const { shop } = session;
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "delete") {
    const id = formData.get("id");
    await prisma.upsellRule.delete({ where: { id } });
    return json({ ok: true });
  }

  if (intent === "toggle") {
    const id = formData.get("id");
    const current = await prisma.upsellRule.findUnique({ where: { id } });
    await prisma.upsellRule.update({
      where: { id },
      data: { isActive: !current.isActive },
    });
    return json({ ok: true });
  }

  if (intent === "create") {
    await prisma.upsellRule.create({
      data: {
        shop,
        triggerProductId: formData.get("triggerProductId"),
        triggerProductTitle: formData.get("triggerProductTitle"),
        upsellProductId: formData.get("upsellProductId"),
        upsellProductTitle: formData.get("upsellProductTitle"),
        upsellVariantId: formData.get("upsellVariantId"),
        upsellImageUrl: formData.get("upsellImageUrl") || null,
        upsellPrice: formData.get("upsellPrice") || null,
        discountPercent: formData.get("discountPercent")
          ? parseFloat(formData.get("discountPercent"))
          : null,
      },
    });
    return json({ ok: true });
  }

  return json({ error: "Unknown intent" }, { status: 400 });
};

export default function Recommendations() {
  const { rules } = useLoaderData();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isLoading = navigation.state === "submitting";

  const [showModal, setShowModal] = useState(false);
  const [discountInput, setDiscountInput] = useState("");
  const [pendingRule, setPendingRule] = useState(null);
  const [bannerMessage, setBannerMessage] = useState(null);

  const handleDelete = useCallback(
    (id) => {
      if (!confirm("Delete this upsell rule?")) return;
      submit({ intent: "delete", id }, { method: "post" });
    },
    [submit]
  );

  const handleToggle = useCallback(
    (id) => {
      submit({ intent: "toggle", id }, { method: "post" });
    },
    [submit]
  );

  const handleAddRule = useCallback(async () => {
    // Step 1: Pick the trigger product (what's already in the cart)
    const triggerSelection = await shopify.resourcePicker({
      type: "product",
      action: "select",
      multiple: false,
      filter: { variants: false },
    });
    if (!triggerSelection?.length) return;

    // Step 2: Pick the upsell product (what to recommend)
    const upsellSelection = await shopify.resourcePicker({
      type: "product",
      action: "select",
      multiple: false,
      filter: { variants: false },
    });
    if (!upsellSelection?.length) return;

    const trigger = triggerSelection[0];
    const upsell = upsellSelection[0];

    setPendingRule({
      triggerProductId: trigger.id,
      triggerProductTitle: trigger.title,
      upsellProductId: upsell.id,
      upsellProductTitle: upsell.title,
      upsellVariantId: upsell.variants[0].id,
      upsellImageUrl: upsell.images?.[0]?.originalSrc || "",
      upsellPrice: upsell.variants[0].price,
    });
    setDiscountInput("");
    setShowModal(true);
  }, []);

  const handleConfirmRule = useCallback(() => {
    if (!pendingRule) return;
    submit(
      {
        intent: "create",
        ...pendingRule,
        discountPercent: discountInput || "",
      },
      { method: "post" }
    );
    setShowModal(false);
    setPendingRule(null);
    setBannerMessage("Upsell rule created successfully.");
  }, [pendingRule, discountInput, submit]);

  return (
    <Page
      title="Upsell Rules"
      subtitle="Rules are checked in order. The first matching rule is shown at checkout."
      primaryAction={{
        content: "Add rule",
        onAction: handleAddRule,
        loading: isLoading,
      }}
    >
      {bannerMessage && (
        <Box paddingBlockEnd="400">
          <Banner
            tone="success"
            onDismiss={() => setBannerMessage(null)}
          >
            {bannerMessage}
          </Banner>
        </Box>
      )}

      <Layout>
        <Layout.Section>
          <Card padding="0">
            {rules.length === 0 ? (
              <Box padding="600">
                <EmptyState
                  heading="No upsell rules yet"
                  action={{ content: "Add your first rule", onAction: handleAddRule }}
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                >
                  <p>
                    Create rules to show a specific upsell product whenever a
                    certain product appears in the buyer's cart.
                  </p>
                </EmptyState>
              </Box>
            ) : (
              <ResourceList
                resourceName={{ singular: "rule", plural: "rules" }}
                items={rules}
                loading={isLoading}
                renderItem={(rule) => (
                  <ResourceItem
                    id={rule.id}
                    media={
                      rule.upsellImageUrl ? (
                        <Thumbnail
                          source={rule.upsellImageUrl}
                          alt={rule.upsellProductTitle}
                          size="small"
                        />
                      ) : (
                        <Avatar
                          customer
                          size="md"
                          name={rule.upsellProductTitle}
                        />
                      )
                    }
                    shortcutActions={[
                      {
                        content: rule.isActive ? "Disable" : "Enable",
                        onAction: () => handleToggle(rule.id),
                      },
                      {
                        content: "Delete",
                        destructive: true,
                        onAction: () => handleDelete(rule.id),
                      },
                    ]}
                  >
                    <BlockStack gap="100">
                      <InlineStack gap="200" align="start">
                        <Text variant="bodyMd" fontWeight="semibold">
                          Cart has: {rule.triggerProductTitle}
                        </Text>
                        <Badge tone={rule.isActive ? "success" : "enabled"}>
                          {rule.isActive ? "Active" : "Disabled"}
                        </Badge>
                      </InlineStack>
                      <Text variant="bodySm" tone="subdued">
                        Show upsell:{" "}
                        <Text as="span" fontWeight="medium">
                          {rule.upsellProductTitle}
                        </Text>
                        {rule.upsellPrice && ` — $${rule.upsellPrice}`}
                        {rule.discountPercent &&
                          ` (${rule.discountPercent}% discount)`}
                      </Text>
                    </BlockStack>
                  </ResourceItem>
                )}
              />
            )}
          </Card>
        </Layout.Section>

        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="300">
              <Text variant="headingMd" as="h2">
                How it works
              </Text>
              <BlockStack gap="200">
                <Text variant="bodySm">
                  <strong>1.</strong> When a buyer reaches checkout, the app
                  checks their cart items against your rules.
                </Text>
                <Text variant="bodySm">
                  <strong>2.</strong> The first matching rule is used to display
                  an upsell product inside the checkout page.
                </Text>
                <Text variant="bodySm">
                  <strong>3.</strong> If no rule matches, Shopify's native
                  product recommendations are used as a fallback (if enabled in
                  Settings).
                </Text>
                <Text variant="bodySm">
                  <strong>4.</strong> Buyers can add the upsell product with one
                  tap without leaving the checkout flow.
                </Text>
              </BlockStack>
              <Divider />
              <Button url="/app/settings" variant="plain">
                Configure extension settings →
              </Button>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>

      {/* Create Rule Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Confirm upsell rule"
        primaryAction={{
          content: "Create rule",
          onAction: handleConfirmRule,
        }}
        secondaryActions={[
          { content: "Cancel", onAction: () => setShowModal(false) },
        ]}
      >
        <Modal.Section>
          {pendingRule && (
            <BlockStack gap="400">
              <BlockStack gap="100">
                <Text variant="bodyMd" fontWeight="semibold">
                  Trigger product (already in cart)
                </Text>
                <Text variant="bodyMd">{pendingRule.triggerProductTitle}</Text>
              </BlockStack>
              <BlockStack gap="100">
                <Text variant="bodyMd" fontWeight="semibold">
                  Upsell product (to recommend)
                </Text>
                <InlineStack gap="300" align="start">
                  {pendingRule.upsellImageUrl && (
                    <Thumbnail
                      source={pendingRule.upsellImageUrl}
                      alt={pendingRule.upsellProductTitle}
                      size="small"
                    />
                  )}
                  <BlockStack gap="050">
                    <Text variant="bodyMd">{pendingRule.upsellProductTitle}</Text>
                    {pendingRule.upsellPrice && (
                      <Text variant="bodySm" tone="subdued">
                        ${pendingRule.upsellPrice}
                      </Text>
                    )}
                  </BlockStack>
                </InlineStack>
              </BlockStack>
              <TextField
                label="Discount percentage (optional)"
                type="number"
                min="0"
                max="100"
                suffix="%"
                value={discountInput}
                onChange={setDiscountInput}
                helpText="If set, this discount is shown in the checkout extension (display only — apply actual discounts via Shopify Scripts or Discounts)."
                autoComplete="off"
              />
            </BlockStack>
          )}
        </Modal.Section>
      </Modal>
    </Page>
  );
}
