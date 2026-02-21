import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  InlineStack,
  Text,
  Button,
  Box,
  Divider,
  Badge,
  EmptyState,
  CalloutCard,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const { shop } = session;

  const [totalRules, activeRules] = await Promise.all([
    prisma.upsellRule.count({ where: { shop } }),
    prisma.upsellRule.count({ where: { shop, isActive: true } }),
  ]);

  const recentRules = await prisma.upsellRule.findMany({
    where: { shop, isActive: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return json({ totalRules, activeRules, recentRules });
};

export default function Index() {
  const { totalRules, activeRules, recentRules } = useLoaderData();

  return (
    <Page title="Checkout Upsell">
      <Layout>
        {/* Stats Row */}
        <Layout.Section>
          <InlineStack gap="400" wrap={false}>
            <Box
              background="bg-surface"
              borderWidth="025"
              borderColor="border"
              borderRadius="200"
              padding="400"
              width="50%"
            >
              <BlockStack gap="100">
                <Text variant="headingXl" as="p">
                  {activeRules}
                </Text>
                <Text variant="bodyMd" as="p" tone="subdued">
                  Active upsell rules
                </Text>
              </BlockStack>
            </Box>
            <Box
              background="bg-surface"
              borderWidth="025"
              borderColor="border"
              borderRadius="200"
              padding="400"
              width="50%"
            >
              <BlockStack gap="100">
                <Text variant="headingXl" as="p">
                  {totalRules}
                </Text>
                <Text variant="bodyMd" as="p" tone="subdued">
                  Total rules created
                </Text>
              </BlockStack>
            </Box>
          </InlineStack>
        </Layout.Section>

        {/* Quick Action */}
        <Layout.Section>
          <CalloutCard
            title="Boost your average order value"
            illustration="https://cdn.shopify.com/s/assets/admin/checkout/settings-customizecart-705f57c725ac05be5a34ec20c05b94298cb8afd10aac7bd9c7ad02030f48cfa0.svg"
            primaryAction={{
              content: "Manage upsell rules",
              url: "/app/recommendations",
            }}
            secondaryAction={{
              content: "Configure settings",
              url: "/app/settings",
            }}
          >
            <p>
              Show relevant product upsells directly inside the Shopify checkout.
              Create rules to target specific cart items, or let Shopify's
              recommendation engine decide automatically.
            </p>
          </CalloutCard>
        </Layout.Section>

        {/* Recent Rules */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text variant="headingMd" as="h2">
                  Active Upsell Rules
                </Text>
                <Button url="/app/recommendations" variant="plain">
                  View all
                </Button>
              </InlineStack>

              {recentRules.length === 0 ? (
                <EmptyState
                  heading="No upsell rules yet"
                  action={{
                    content: "Add your first rule",
                    url: "/app/recommendations",
                  }}
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                >
                  <p>
                    Create rules to show targeted upsells when specific products
                    are in the cart.
                  </p>
                </EmptyState>
              ) : (
                <BlockStack gap="200">
                  {recentRules.map((rule, index) => (
                    <div key={rule.id}>
                      {index > 0 && <Divider />}
                      <Box paddingBlockStart="200">
                        <InlineStack align="space-between" wrap={false}>
                          <BlockStack gap="050">
                            <Text variant="bodyMd" fontWeight="semibold">
                              {rule.triggerProductTitle}
                            </Text>
                            <Text variant="bodySm" tone="subdued">
                              → Upsell: {rule.upsellProductTitle}
                              {rule.upsellPrice && ` ($${rule.upsellPrice})`}
                            </Text>
                          </BlockStack>
                          <InlineStack gap="200">
                            {rule.discountPercent && (
                              <Badge tone="success">
                                {rule.discountPercent}% off
                              </Badge>
                            )}
                            <Badge tone="success">Active</Badge>
                          </InlineStack>
                        </InlineStack>
                      </Box>
                    </div>
                  ))}
                </BlockStack>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* Setup Guide */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text variant="headingMd" as="h2">
                Setup Guide
              </Text>
              <BlockStack gap="300">
                {[
                  {
                    step: "1",
                    title: "Create upsell rules",
                    desc: "Go to Upsell Rules and define which products to recommend.",
                    done: totalRules > 0,
                  },
                  {
                    step: "2",
                    title: "Add the extension to your checkout",
                    desc: "In your Shopify admin, go to Settings → Checkout → Customize and add the Upsell block.",
                    done: false,
                  },
                  {
                    step: "3",
                    title: "Configure the extension settings",
                    desc: "Set the heading text and number of products to display.",
                    done: false,
                  },
                ].map(({ step, title, desc, done }) => (
                  <InlineStack key={step} gap="300" wrap={false} align="start">
                    <Box
                      background={done ? "bg-fill-success" : "bg-fill-secondary"}
                      borderRadius="full"
                      padding="150"
                      minWidth="2rem"
                    >
                      <Text
                        variant="bodySm"
                        fontWeight="bold"
                        tone={done ? "success" : undefined}
                        alignment="center"
                      >
                        {done ? "✓" : step}
                      </Text>
                    </Box>
                    <BlockStack gap="050">
                      <Text variant="bodyMd" fontWeight="semibold">
                        {title}
                      </Text>
                      <Text variant="bodySm" tone="subdued">
                        {desc}
                      </Text>
                    </BlockStack>
                  </InlineStack>
                ))}
              </BlockStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
