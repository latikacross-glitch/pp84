import React, { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  getProcessorDescriptor,
  type UniversalProcessorType,
} from '../../dsp/effects/UniversalProcessorCatalog';

export interface ProcessorCatalogOptionItem {
  type: string;
  name: string;
}

export interface ProcessorCatalogGroup<
  T extends ProcessorCatalogOptionItem = ProcessorCatalogOptionItem
> {
  key: string;
  label: string;
  items: readonly T[];
}

export interface ProcessorLeadingOption {
  value: string;
  label: string;
}

export interface OnDemandProcessorSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children' | 'value' | 'onChange'> {
  value: string;
  onChange: React.ChangeEventHandler<HTMLSelectElement>;
  groups?: readonly ProcessorCatalogGroup[];
  items?: readonly ProcessorCatalogOptionItem[];
  extraLeadingOptions?: readonly ProcessorLeadingOption[];
  formatOptionLabel?: (item: ProcessorCatalogOptionItem) => string;
}

function defaultFormatLabel(item: ProcessorCatalogOptionItem): string {
  return item.name;
}

export const OnDemandProcessorSelect: React.FC<OnDemandProcessorSelectProps> = React.memo(({
  value,
  onChange,
  groups,
  items,
  extraLeadingOptions,
  formatOptionLabel = defaultFormatLabel,
  disabled,
  onPointerDown,
  onMouseDown,
  onFocus,
  onBlur,
  onKeyDown,
  ...selectProps
}) => {
  const [expanded, setExpanded] = useState(false);

  const expandSynchronously = () => {
    if (disabled || expanded) return;
    flushSync(() => {
      setExpanded(true);
    });
  };

  const selectedExtraMatch = useMemo(
    () => extraLeadingOptions?.find((opt) => opt.value === value) ?? null,
    [extraLeadingOptions, value]
  );

  const collapsedLabel = useMemo(() => {
    if (selectedExtraMatch) return selectedExtraMatch.label;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type === value) {
          return formatOptionLabel(items[i]);
        }
      }
    }
    if (groups) {
      for (let g = 0; g < groups.length; g++) {
        const groupItems = groups[g].items;
        for (let i = 0; i < groupItems.length; i++) {
          if (groupItems[i].type === value) {
            return formatOptionLabel(groupItems[i]);
          }
        }
      }
    }
    if (!value) return '';
    return getProcessorDescriptor(value as UniversalProcessorType).name;
  }, [selectedExtraMatch, items, groups, value, formatOptionLabel]);

  return (
    <select
      {...selectProps}
      value={value}
      disabled={disabled}
      onChange={onChange}
      onPointerDown={(e) => {
        expandSynchronously();
        onPointerDown?.(e);
      }}
      onMouseDown={(e) => {
        expandSynchronously();
        onMouseDown?.(e);
      }}
      onFocus={(e) => {
        expandSynchronously();
        onFocus?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' && e.key !== 'Escape') {
          expandSynchronously();
        }
        onKeyDown?.(e);
      }}
      onBlur={(e) => {
        if (expanded) {
          setExpanded(false);
        }
        onBlur?.(e);
      }}
    >
      {expanded ? (
        <>
          {extraLeadingOptions?.map((opt) => (
            <option key={`lead-${opt.value}`} value={opt.value}>
              {opt.label}
            </option>
          ))}
          {groups?.map((group) => (
            <optgroup key={group.key} label={group.label}>
              {group.items.map((item) => (
                <option key={item.type} value={item.type}>
                  {formatOptionLabel(item)}
                </option>
              ))}
            </optgroup>
          ))}
          {items?.map((item) => (
            <option key={item.type} value={item.type}>
              {formatOptionLabel(item)}
            </option>
          ))}
        </>
      ) : (
        <>
          {extraLeadingOptions?.map((opt) => (
            <option key={`lead-${opt.value}`} value={opt.value}>
              {opt.label}
            </option>
          ))}
          {!selectedExtraMatch && (
            <option value={value}>{collapsedLabel}</option>
          )}
        </>
      )}
    </select>
  );
});
OnDemandProcessorSelect.displayName = 'OnDemandProcessorSelect';
