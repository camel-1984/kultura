UPDATE recovery_supplement_overrides AS o SET dose=0.08
WHERE o.dose=80 AND o.unit='g' AND EXISTS (
  SELECT 1 FROM recovery_habits h WHERE h.owner=o.owner AND h.id=o.habit AND lower(trim(h.name))='caffeine'
);
UPDATE recovery_habits SET dose=0.08 WHERE dose=80 AND unit='g' AND lower(trim(name))='caffeine';
