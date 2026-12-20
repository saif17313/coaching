"use client";
import React from "react";
import { Sheet } from "../ui";

/**
 * A panel over the page: a sheet from the bottom on phones, a dialog on wider screens.
 * Escape, the close button or a tap outside closes it; the footer holds the actions.
 */
export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Sheet open title={title} description={description} onClose={onClose} footer={footer} wide={wide}>
      {children}
    </Sheet>
  );
}
