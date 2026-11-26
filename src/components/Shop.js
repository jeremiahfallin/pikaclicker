import { memo, useState } from "react";
import {
  Button,
  Flex,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Box,
  Heading,
  Text,
  RadioGroup,
  Radio,
  Center,
} from "@chakra-ui/react";
import useGameStore from "@/hooks/useGameStore";
import { shops } from "@/constants";
import { getHexDetails } from "@/utils";

function Shop({ isOpen, onClose }) {
  const [purchaseAmount, setPurchaseAmount] = useState("1");
  const coins = useGameStore((state) => state.player.coins);
  const playerItems = useGameStore((state) => state.player.items);
  const clickMultiplier = useGameStore((state) => state.clickMultiplier);
  const currentHex = useGameStore((state) => state.player.currentHex);
  const currentTown = getHexDetails(currentHex.q, currentHex.r);
  const shopItems = shops.find((shop) => shop.town === currentTown.name).items;
  const clickMultiplierCost = Math.floor(200 * Math.pow(1.5, clickMultiplier));

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Shop</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Flex direction="row" gap={8} wrap="wrap">
            <Box>
              <Heading as="h3" size="sm">
                Click Multiplier
              </Heading>
              <Text>Current: {clickMultiplier}</Text>
              <Text>Cost: {clickMultiplierCost}</Text>
              <Button
                size="sm"
                isDisabled={coins < clickMultiplierCost}
                onClick={() => {
                  if (coins >= clickMultiplierCost) {
                    useGameStore.setState((state) => ({
                      clickMultiplier: state.clickMultiplier + 1,
                      player: {
                        ...state.player,
                        coins: state.player.coins - clickMultiplierCost,
                      },
                    }));
                  }
                }}
              >
                Buy
              </Button>
            </Box>
            {shopItems.map((item, idx) => {
              const amount = parseInt(purchaseAmount, 10);
              const totalCost = item.price * amount;

              return (
                <Box key={`${item.name}-${idx}`}>
                  <Heading as="h3" size="sm">
                    {item.name}
                  </Heading>
                  <Text>{item.description}</Text>
                  <Text>Cost: {totalCost}</Text>
                  <Button
                    size="sm"
                    isDisabled={coins < totalCost}
                    onClick={() => {
                      if (coins >= totalCost) {
                        const itemIndex = playerItems.findIndex(
                          (i) => i.name === item.name
                        );
                        const newItems =
                          itemIndex !== -1
                            ? playerItems.map((owned, i) =>
                                i === itemIndex
                                  ? {
                                      ...owned,
                                      quantity: owned.quantity + amount,
                                    }
                                  : owned
                              )
                            : [...playerItems, { ...item, quantity: amount }];
                        useGameStore.setState((state) => ({
                          player: {
                            ...state.player,
                            coins: state.player.coins - totalCost,
                            items: newItems,
                          },
                        }));
                      }
                    }}
                  >
                    Buy
                  </Button>
                </Box>
              );
            })}
          </Flex>
        </ModalBody>

        <ModalFooter gap={10}>
          <RadioGroup value={purchaseAmount} onChange={setPurchaseAmount}>
            <Center gap={2}>
              <Box>Amount:</Box>
              <Radio value={"1"}>1</Radio>
              <Radio value={"10"}>10</Radio>
              <Radio value={"50"}>50</Radio>
              <Radio value={"100"}>100</Radio>
            </Center>
          </RadioGroup>
          <Box>Coins: {coins}</Box>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export default memo(Shop);
